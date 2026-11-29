create function public.correct_feedback(
  target_feedback_id uuid,
  corrections jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_feedback public.feedbacks%rowtype;
  correction_field text;
  old_value text;
  new_value text;
  new_product_id uuid;
  new_product_label text;
  old_categories text;
  new_categories text;
  category_slugs text[];
  valid_category_count integer;
begin
  if public.current_app_role() not in ('marketing', 'admin') then
    raise exception 'Seuls les rôles marketing et admin peuvent corriger un retour.';
  end if;

  if jsonb_typeof(corrections) is distinct from 'object'
     or corrections = '{}'::jsonb then
    raise exception 'Les corrections doivent être un objet JSON non vide.';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(corrections) as requested(key)
    where requested.key not in (
      'product_id',
      'doctor_specialty',
      'objection_or_need',
      'competitor_mentioned',
      'sentiment',
      'adverse_event_excerpt',
      'categories',
      'needs_review'
    )
  ) then
    raise exception 'Un champ de correction n’est pas autorisé.';
  end if;

  select *
  into current_feedback
  from public.feedbacks
  where id = target_feedback_id
  for update;

  if not found or current_feedback.processing_status <> 'completed' then
    raise exception 'Le retour est introuvable ou pas encore traité.';
  end if;

  if corrections ? 'product_id' then
    new_value := corrections ->> 'product_id';
    if nullif(new_value, '') is null then
      new_product_id := null;
      new_product_label := null;
    else
      select id, name
      into new_product_id, new_product_label
      from public.products
      where id = new_value::uuid
        and active;
      if not found then
        raise exception 'Le produit sélectionné est introuvable ou inactif.';
      end if;
    end if;

    old_value := format(
      '%s [%s]',
      coalesce(current_feedback.product_label_ai, 'non identifié'),
      coalesce(current_feedback.product_id::text, 'non lié')
    );
    new_value := format(
      '%s [%s]',
      coalesce(new_product_label, 'non identifié'),
      coalesce(new_product_id::text, 'non lié')
    );
    if current_feedback.product_id is distinct from new_product_id
       or current_feedback.product_label_ai is distinct from new_product_label then
      insert into public.feedback_corrections (
        feedback_id, field, old_value, new_value, corrected_by
      ) values (
        target_feedback_id, 'product_id', old_value, new_value, (select auth.uid())
      );
      update public.feedbacks
      set product_id = new_product_id,
          product_label_ai = new_product_label
      where id = target_feedback_id;
    end if;
  end if;

  foreach correction_field in array array[
    'doctor_specialty',
    'objection_or_need',
    'competitor_mentioned',
    'adverse_event_excerpt'
  ]
  loop
    if corrections ? correction_field then
      new_value := corrections ->> correction_field;
      execute format(
        'select %I from public.feedbacks where id = $1',
        correction_field
      )
      into old_value
      using target_feedback_id;

      if old_value is distinct from new_value then
        insert into public.feedback_corrections (
          feedback_id, field, old_value, new_value, corrected_by
        ) values (
          target_feedback_id, correction_field, old_value, new_value, (select auth.uid())
        );
        execute format(
          'update public.feedbacks set %I = $1 where id = $2',
          correction_field
        )
        using new_value, target_feedback_id;
      end if;
    end if;
  end loop;

  if corrections ? 'sentiment' then
    new_value := nullif(corrections ->> 'sentiment', '');
    if new_value is not null and new_value not in ('positif', 'mitigé', 'négatif') then
      raise exception 'Le sentiment sélectionné n’est pas autorisé.';
    end if;
    old_value := current_feedback.sentiment::text;
    if old_value is distinct from new_value then
      insert into public.feedback_corrections (
        feedback_id, field, old_value, new_value, corrected_by
      ) values (
        target_feedback_id, 'sentiment', old_value, new_value, (select auth.uid())
      );
      update public.feedbacks
      set sentiment = new_value::public.feedback_sentiment
      where id = target_feedback_id;
    end if;
  end if;

  if corrections ? 'categories' then
    if jsonb_typeof(corrections -> 'categories') is distinct from 'array' then
      raise exception 'Les catégories doivent être fournies sous forme de liste.';
    end if;

    select coalesce(string_agg(category.slug, ',' order by category.slug), '')
    into old_categories
    from public.feedback_categories as feedback_category
    join public.categories as category on category.id = feedback_category.category_id
    where feedback_category.feedback_id = target_feedback_id;

    select coalesce(array_agg(value), array[]::text[])
    into category_slugs
    from jsonb_array_elements_text(corrections -> 'categories') as input(value);

    select count(*)
    into valid_category_count
    from public.categories
    where active and slug = any(category_slugs);

    if valid_category_count <> coalesce(cardinality(category_slugs), 0) then
      raise exception 'Une ou plusieurs catégories sont inconnues ou inactives.';
    end if;

    select coalesce(string_agg(slug, ',' order by slug), '')
    into new_categories
    from unnest(category_slugs) as selected(slug);

    if old_categories is distinct from new_categories then
      insert into public.feedback_corrections (
        feedback_id, field, old_value, new_value, corrected_by
      ) values (
        target_feedback_id, 'categories', old_categories, new_categories, (select auth.uid())
      );
      delete from public.feedback_categories
      where feedback_id = target_feedback_id;
      insert into public.feedback_categories (feedback_id, category_id)
      select target_feedback_id, id
      from public.categories
      where active and slug = any(category_slugs);
    end if;
  end if;

  if corrections ? 'needs_review' then
    if corrections ->> 'needs_review' is distinct from 'false' then
      raise exception 'Le drapeau « à vérifier » ne peut qu’être effacé.';
    end if;
    if current_feedback.needs_review then
      insert into public.feedback_corrections (
        feedback_id, field, old_value, new_value, corrected_by
      ) values (
        target_feedback_id, 'needs_review', 'true', 'false', (select auth.uid())
      );
      update public.feedbacks
      set needs_review = false,
          reviewed_by = (select auth.uid()),
          reviewed_at = now()
      where id = target_feedback_id;
    end if;
  end if;
end;
$$;

revoke all on function public.correct_feedback(uuid, jsonb) from public, anon;
grant execute on function public.correct_feedback(uuid, jsonb) to authenticated;
