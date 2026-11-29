
-- Source migration: 20261129000000_initial_schema.sql

create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum (
  'msr',
  'manager',
  'marketing',
  'pharmacovigilance',
  'admin'
);

create type public.feedback_source as enum ('voice', 'text', 'photo', 'mixed');
create type public.feedback_sentiment as enum ('positif', 'mitigé', 'négatif');
create type public.alert_type as enum ('adverse_event');
create type public.alert_status as enum ('open', 'treated');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'msr',
  region text,
  manager_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  label_fr text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.feedbacks (
  id uuid primary key default gen_random_uuid(),
  msr_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  source public.feedback_source not null,
  raw_text_anonymized text not null,
  transcript_duration_s numeric,
  product_id uuid references public.products (id) on delete set null,
  product_label_ai text,
  doctor_specialty text,
  objection_or_need text,
  competitor_mentioned text,
  sentiment public.feedback_sentiment,
  adverse_event boolean not null default false,
  adverse_event_excerpt text,
  confidence numeric check (confidence between 0 and 1),
  needs_review boolean not null default false,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  region text,
  document_extraction jsonb,
  document_image_paths text[] not null default '{}',
  constraint transcript_duration_nonnegative check (
    transcript_duration_s is null or transcript_duration_s >= 0
  )
);

create table public.feedback_categories (
  feedback_id uuid not null references public.feedbacks (id) on delete cascade,
  category_id uuid not null references public.categories (id),
  primary key (feedback_id, category_id)
);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null unique references public.feedbacks (id) on delete cascade,
  type public.alert_type not null default 'adverse_event',
  status public.alert_status not null default 'open',
  created_at timestamptz not null default now(),
  treated_by uuid references public.profiles (id) on delete set null,
  treated_at timestamptz
);

create table public.feedback_corrections (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks (id) on delete cascade,
  field text not null,
  old_value text,
  new_value text,
  corrected_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.insight_summaries (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  product_id uuid references public.products (id) on delete set null,
  region text,
  text text not null,
  created_at timestamptz not null default now(),
  constraint insight_period_order check (period_end >= period_start)
);

create index feedbacks_msr_created_idx on public.feedbacks (msr_id, created_at desc);
create index feedbacks_created_idx on public.feedbacks (created_at desc);
create index feedbacks_product_idx on public.feedbacks (product_id);
create index feedbacks_region_idx on public.feedbacks (region);
create index feedbacks_review_idx on public.feedbacks (needs_review) where needs_review;
create index alerts_status_created_idx on public.alerts (status, created_at desc);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid())
$$;

create function public.is_manager_of(target_msr_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = target_msr_id
      and manager_id = (select auth.uid())
  )
$$;

revoke all on function public.current_app_role() from public, anon;
revoke all on function public.is_manager_of(uuid) from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_manager_of(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.categories enable row level security;
alter table public.feedbacks enable row level security;
alter table public.feedback_categories enable row level security;
alter table public.alerts enable row level security;
alter table public.feedback_corrections enable row level security;
alter table public.insight_summaries enable row level security;

create policy "Profiles are visible to their owner and privileged roles"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or public.current_app_role() in ('marketing', 'admin')
  or manager_id = (select auth.uid())
);

create policy "Users can update their own profile details"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

revoke update on public.profiles from authenticated;
grant update (full_name, region) on public.profiles to authenticated;

create policy "Authenticated users can read products"
on public.products for select to authenticated using (true);

create policy "Admins can manage products"
on public.products for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

create policy "Authenticated users can read categories"
on public.categories for select to authenticated using (true);

create policy "Admins can manage categories"
on public.categories for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

create policy "Users can read permitted feedback"
on public.feedbacks for select to authenticated
using (
  msr_id = (select auth.uid())
  or public.is_manager_of(msr_id)
  or public.current_app_role() in ('marketing', 'admin')
  or (
    public.current_app_role() = 'pharmacovigilance'
    and exists (
      select 1 from public.alerts
      where alerts.feedback_id = feedbacks.id
    )
  )
);

create policy "MSRs can create their own feedback"
on public.feedbacks for insert to authenticated
with check (
  msr_id = (select auth.uid())
  and public.current_app_role() = 'msr'
);

create policy "Marketing can update feedback"
on public.feedbacks for update to authenticated
using (public.current_app_role() in ('marketing', 'admin'))
with check (public.current_app_role() in ('marketing', 'admin'));

create policy "Users can read permitted feedback categories"
on public.feedback_categories for select to authenticated
using (
  exists (
    select 1 from public.feedbacks
    where feedbacks.id = feedback_categories.feedback_id
  )
);

create policy "Marketing can manage feedback categories"
on public.feedback_categories for all to authenticated
using (public.current_app_role() in ('marketing', 'admin'))
with check (public.current_app_role() in ('marketing', 'admin'));

create policy "Pharmacovigilance and admins can read alerts"
on public.alerts for select to authenticated
using (public.current_app_role() in ('pharmacovigilance', 'admin'));

create policy "Pharmacovigilance can treat alerts"
on public.alerts for update to authenticated
using (
  public.current_app_role() = 'pharmacovigilance'
  and status = 'open'
)
with check (
  public.current_app_role() = 'pharmacovigilance'
  and status = 'treated'
  and treated_by = (select auth.uid())
  and treated_at is not null
);

revoke update on public.alerts from authenticated;
grant update (status, treated_by, treated_at) on public.alerts to authenticated;

create policy "Users can read permitted corrections"
on public.feedback_corrections for select to authenticated
using (
  exists (
    select 1 from public.feedbacks
    where feedbacks.id = feedback_corrections.feedback_id
  )
);

create policy "Marketing can log feedback corrections"
on public.feedback_corrections for insert to authenticated
with check (
  corrected_by = (select auth.uid())
  and public.current_app_role() in ('marketing', 'admin')
);

create policy "Marketing and admins can read insight summaries"
on public.insight_summaries for select to authenticated
using (public.current_app_role() in ('marketing', 'admin'));

create policy "Marketing and admins can create insight summaries"
on public.insight_summaries for insert to authenticated
with check (public.current_app_role() in ('marketing', 'admin'));

grant select on public.profiles to authenticated;
grant select, insert on public.feedbacks to authenticated;
grant update (
  product_id,
  product_label_ai,
  doctor_specialty,
  objection_or_need,
  competitor_mentioned,
  sentiment,
  adverse_event_excerpt,
  needs_review,
  reviewed_by,
  reviewed_at
) on public.feedbacks to authenticated;
grant select, insert, delete on public.feedback_categories to authenticated;
grant select on public.alerts to authenticated;
grant select, insert on public.feedback_corrections to authenticated;
grant select, insert on public.insight_summaries to authenticated;
grant select, insert, update, delete on public.categories to authenticated;

create view public.powerbi_feedback_overview
with (security_invoker = true)
as
select
  f.id as feedback_id,
  f.created_at,
  f.region,
  f.product_id,
  p.name as product_name,
  f.sentiment,
  f.needs_review,
  f.adverse_event,
  c.slug as category_slug,
  c.label_fr as category_label
from public.feedbacks f
left join public.products p on p.id = f.product_id
left join public.feedback_categories fc on fc.feedback_id = f.id
left join public.categories c on c.id = fc.category_id;

create view public.powerbi_feedback_daily
with (security_invoker = true)
as
select
  date_trunc('day', f.created_at)::date as feedback_date,
  f.region,
  f.product_id,
  p.name as product_name,
  f.sentiment,
  count(*) as feedback_count,
  count(*) filter (where f.needs_review) as review_count,
  count(*) filter (where f.adverse_event) as adverse_event_count
from public.feedbacks f
left join public.products p on p.id = f.product_id
group by 1, 2, 3, 4, 5;

grant select on public.powerbi_feedback_overview to authenticated;
grant select on public.powerbi_feedback_daily to authenticated;


-- Source migration: 20261129001000_feedback_processing_status.sql

alter table public.feedbacks
add column processing_status text not null default 'completed'
check (processing_status in ('processing', 'completed', 'failed'));

create index feedbacks_processing_status_idx
on public.feedbacks (processing_status, created_at desc);


-- Source migration: 20261129002000_atomic_feedback_corrections.sql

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


-- Source migration: 20261129003000_admin_user_management.sql

create function public.admin_update_profile(
  target_user_id uuid,
  target_full_name text,
  target_role public.app_role,
  target_region text,
  target_manager_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_manager_role public.app_role;
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Seul un administrateur peut gérer les profils.';
  end if;

  if nullif(trim(target_full_name), '') is null then
    raise exception 'Le nom complet ne peut pas être vide.';
  end if;

  if target_role = 'msr' and target_manager_id is not null then
    select role
    into selected_manager_role
    from public.profiles
    where id = target_manager_id;
    if selected_manager_role is distinct from 'manager' then
      raise exception 'Le responsable sélectionné n’a pas le rôle manager.';
    end if;
  elsif target_manager_id is not null then
    raise exception 'Seuls les MSR peuvent être rattachés à un manager.';
  end if;

  update public.profiles
  set full_name = trim(target_full_name),
      role = target_role,
      region = nullif(trim(target_region), ''),
      manager_id = target_manager_id
  where id = target_user_id;

  if not found then
    raise exception 'Le profil est introuvable.';
  end if;
end;
$$;

revoke all on function public.admin_update_profile(uuid, text, public.app_role, text, uuid)
from public, anon;
grant execute on function public.admin_update_profile(uuid, text, public.app_role, text, uuid)
to authenticated;


-- Source migration: 20261129004000_insights_and_powerbi_access.sql

alter table public.insight_summaries
  add column category_id uuid references public.categories (id) on delete set null,
  add column created_by uuid references public.profiles (id) on delete set null;

drop policy "Marketing and admins can read insight summaries"
  on public.insight_summaries;
drop policy "Marketing and admins can create insight summaries"
  on public.insight_summaries;

create policy "Permitted roles can read insight summaries"
on public.insight_summaries for select to authenticated
using (
  public.current_app_role() in ('marketing', 'admin')
  or (
    public.current_app_role() = 'manager'
    and created_by = (select auth.uid())
  )
);

create policy "Permitted roles can create insight summaries"
on public.insight_summaries for insert to authenticated
with check (
  (
    public.current_app_role() in ('marketing', 'admin')
    or public.current_app_role() = 'manager'
  )
  and created_by = (select auth.uid())
);

create role powerbi_reader nologin;
grant usage on schema public to powerbi_reader;
grant select on public.powerbi_feedback_overview, public.powerbi_feedback_daily
  to powerbi_reader;
grant select (id, created_at, region, product_id, sentiment, needs_review, adverse_event)
  on public.feedbacks to powerbi_reader;
grant select (id, name) on public.products to powerbi_reader;
grant select (id, slug, label_fr) on public.categories to powerbi_reader;
grant select (feedback_id, category_id)
  on public.feedback_categories to powerbi_reader;

create policy "Power BI can read feedback for reporting"
on public.feedbacks for select to powerbi_reader
using (true);

create policy "Power BI can read products for reporting"
on public.products for select to powerbi_reader
using (true);

create policy "Power BI can read categories for reporting"
on public.categories for select to powerbi_reader
using (true);

create policy "Power BI can read feedback categories for reporting"
on public.feedback_categories for select to powerbi_reader
using (true);


-- Source migration: 20261129005000_sothema_catalogue_and_review.sql

create table public.therapeutic_segments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.products
  add column brand text,
  add column segment_id uuid references public.therapeutic_segments (id),
  add column form_hint text not null default '',
  add column presentations text[] not null default '{}';

alter table public.products
  drop constraint products_name_key;

update public.products
set brand = upper(name)
where brand is null;

alter table public.products
  alter column brand set not null;

alter table public.products
  add constraint products_segment_brand_key unique (segment_id, brand);

create function public.fill_legacy_product_brand()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.brand is null then
    new.brand := upper(new.name);
  end if;
  return new;
end;
$$;

create trigger fill_legacy_product_brand_before_write
before insert or update of name on public.products
for each row execute function public.fill_legacy_product_brand();

alter table public.feedbacks
  add column segment_id uuid references public.therapeutic_segments (id) on delete set null,
  add column product_match_score numeric check (
    product_match_score is null or product_match_score between 0 and 1
  ),
  add column review_reasons text[] not null default '{}',
  add constraint feedback_review_reasons_allowed check (
    review_reasons <@ array[
      'low_confidence',
      'product_unmatched',
      'product_ambiguous',
      'no_category',
      'document_unreadable'
    ]::text[]
  );

alter table public.insight_summaries
  add column segment_id uuid references public.therapeutic_segments (id) on delete set null;

create index feedbacks_segment_created_idx
  on public.feedbacks (segment_id, created_at desc);
create index products_segment_active_idx
  on public.products (segment_id, active);

alter table public.therapeutic_segments enable row level security;

create policy "Authenticated users can read therapeutic segments"
on public.therapeutic_segments for select to authenticated
using (true);

create policy "Admins can manage therapeutic segments"
on public.therapeutic_segments for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

grant select on public.therapeutic_segments to authenticated;
grant insert, update, delete on public.therapeutic_segments to authenticated;
grant select on public.products to authenticated;
grant insert, update, delete on public.products to authenticated;
grant all on public.therapeutic_segments to service_role;
grant all on public.products to service_role;
grant select, insert, update on public.profiles to service_role;
grant select, insert, update on public.categories to service_role;
grant select, insert, update on public.feedbacks to service_role;
grant select, insert, update, delete on public.feedback_categories to service_role;
grant select, insert, update, delete on public.alerts to service_role;

drop view public.powerbi_feedback_overview;
drop view public.powerbi_feedback_daily;

create view public.powerbi_feedback_overview
with (security_invoker = true)
as
select
  f.id as feedback_id,
  f.created_at,
  f.region,
  f.product_id,
  p.brand as product_brand,
  p.name as product_name,
  f.segment_id,
  s.name as therapeutic_segment,
  f.sentiment,
  f.needs_review,
  f.review_reasons,
  f.product_match_score,
  f.adverse_event,
  c.slug as category_slug,
  c.label_fr as category_label
from public.feedbacks f
left join public.products p on p.id = f.product_id
left join public.therapeutic_segments s on s.id = f.segment_id
left join public.feedback_categories fc on fc.feedback_id = f.id
left join public.categories c on c.id = fc.category_id;

create view public.powerbi_feedback_daily
with (security_invoker = true)
as
select
  date_trunc('day', f.created_at)::date as feedback_date,
  f.region,
  f.product_id,
  p.brand as product_brand,
  p.name as product_name,
  f.segment_id,
  s.name as therapeutic_segment,
  f.sentiment,
  count(*) as feedback_count,
  count(*) filter (where f.needs_review) as review_count,
  count(*) filter (where f.adverse_event) as adverse_event_count
from public.feedbacks f
left join public.products p on p.id = f.product_id
left join public.therapeutic_segments s on s.id = f.segment_id
group by 1, 2, 3, 4, 5, 6, 7, 8;

grant select on public.powerbi_feedback_overview to authenticated, powerbi_reader;
grant select on public.powerbi_feedback_daily to authenticated, powerbi_reader;

grant select (id, segment_id, product_match_score, review_reasons)
  on public.feedbacks to powerbi_reader;
grant select (id, brand, segment_id, form_hint, presentations)
  on public.products to powerbi_reader;
grant select on public.therapeutic_segments to powerbi_reader;

create policy "Power BI can read segments for reporting"
on public.therapeutic_segments for select to powerbi_reader
using (true);


-- Source migration: 20261129006000_serverless_feedback_processing.sql

update public.feedbacks
set processing_status = 'error'
where processing_status in ('processing', 'failed');

alter table public.feedbacks
  drop constraint feedbacks_processing_status_check;

alter table public.feedbacks
  add constraint feedbacks_processing_status_check
  check (processing_status in ('pending', 'completed', 'error'));

alter table public.feedbacks
  alter column processing_status set default 'pending';


-- Source migration: 20261129007000_feedback_segment_sync.sql

update public.feedbacks as feedback
set segment_id = product.segment_id
from public.products as product
where feedback.product_id = product.id
  and feedback.segment_id is distinct from product.segment_id;

create function public.set_feedback_segment_from_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.product_id is null then
    new.segment_id := null;
  else
    select product.segment_id
    into new.segment_id
    from public.products as product
    where product.id = new.product_id;
  end if;
  return new;
end;
$$;

create trigger set_feedback_segment_from_product_before_write
before insert or update of product_id on public.feedbacks
for each row
execute function public.set_feedback_segment_from_product();

create function public.sync_feedback_segments_from_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.feedbacks
  set segment_id = new.segment_id
  where product_id = new.id
    and segment_id is distinct from new.segment_id;
  return new;
end;
$$;

create trigger sync_feedback_segments_after_product_update
after update of segment_id on public.products
for each row
when (old.segment_id is distinct from new.segment_id)
execute function public.sync_feedback_segments_from_product();

create function public.deactivate_products_with_archived_segment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.active and not new.active then
    update public.products
    set active = false
    where segment_id = new.id
      and active;
  end if;
  return new;
end;
$$;

create trigger deactivate_products_after_segment_archival
after update of active on public.therapeutic_segments
for each row
when (old.active is distinct from new.active)
execute function public.deactivate_products_with_archived_segment();

revoke all on function public.set_feedback_segment_from_product() from public, anon, authenticated;
revoke all on function public.sync_feedback_segments_from_product() from public, anon, authenticated;
revoke all on function public.deactivate_products_with_archived_segment() from public, anon, authenticated;

-- Territories, doctor portfolios, hierarchy-aware access and coverage reporting.
create table if not exists public.territories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('city', 'region')),
  parent_id uuid references public.territories(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  specialty text not null,
  city text,
  territory_id uuid references public.territories(id) on delete set null,
  sector text check (sector in ('public', 'private', 'mixed')),
  priority text not null default 'B' check (priority in ('A', 'B', 'C')),
  is_active boolean not null default true,
  external_ref text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.msr_doctors (
  msr_id uuid not null references public.profiles(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  visit_frequency_days integer check (visit_frequency_days is null or visit_frequency_days > 0),
  created_at timestamptz not null default now(),
  primary key (msr_id, doctor_id)
);

alter table public.profiles
  add column if not exists territory_id uuid references public.territories(id) on delete set null;
alter table public.feedbacks
  add column if not exists doctor_id uuid references public.doctors(id) on delete set null,
  add column if not exists territory_id uuid references public.territories(id) on delete set null,
  add column if not exists manager_id uuid references public.profiles(id) on delete set null;

create index if not exists feedbacks_doctor_created_idx on public.feedbacks (doctor_id, created_at desc);
create index if not exists feedbacks_territory_created_idx on public.feedbacks (territory_id, created_at desc);
create index if not exists feedbacks_manager_idx on public.feedbacks (manager_id);
create index if not exists msr_doctors_msr_idx on public.msr_doctors (msr_id);
create index if not exists doctors_territory_active_idx on public.doctors (territory_id, is_active);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  entity_type text not null,
  entity_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.is_manager_of(target_msr_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles as manager
    join public.profiles as member on member.id = target_msr_id
    where manager.id = (select auth.uid()) and manager.role = 'manager'
      and (member.manager_id = manager.id or
        (manager.territory_id is not null and member.territory_id = manager.territory_id))
  )
$$;

create or replace function public.in_my_portfolio(target_doctor_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles as viewer
    join public.msr_doctors as portfolio on portfolio.msr_id = viewer.id
    where viewer.id = (select auth.uid()) and viewer.role = 'msr'
      and portfolio.doctor_id = target_doctor_id
  )
$$;

create or replace function public.can_read_profile(target_profile_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles as viewer
    join public.profiles as target on target.id = target_profile_id
    where viewer.id = (select auth.uid()) and (
      viewer.id = target.id or viewer.role in ('marketing', 'admin')
      or (viewer.role = 'msr' and target.id = viewer.manager_id)
      or (viewer.role = 'manager' and (
        target.manager_id = viewer.id or
        (viewer.territory_id is not null and target.territory_id = viewer.territory_id)
      ))
    )
  )
$$;

create or replace function public.can_read_doctor(target_doctor_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.doctors as doctor
    join public.profiles as viewer on viewer.id = (select auth.uid())
    where doctor.id = target_doctor_id and (
      viewer.role in ('marketing', 'admin') or public.in_my_portfolio(doctor.id)
      or (viewer.role = 'manager' and (
        doctor.territory_id = viewer.territory_id
        or exists (
          select 1 from public.msr_doctors as portfolio
          join public.profiles as msr on msr.id = portfolio.msr_id
          where portfolio.doctor_id = doctor.id and public.is_manager_of(msr.id)
        )
      ))
      or (viewer.role = 'pharmacovigilance' and exists (
        select 1 from public.feedbacks as feedback
        join public.alerts as alert on alert.feedback_id = feedback.id
        where feedback.doctor_id = doctor.id
      ))
    )
  )
$$;

create or replace function public.can_read_territory(target_territory_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles as viewer
    where viewer.id = (select auth.uid()) and (
      viewer.role in ('marketing', 'admin') or viewer.territory_id = target_territory_id
      or (viewer.role = 'msr' and exists (
        select 1 from public.profiles as manager
        where manager.id = viewer.manager_id and manager.territory_id = target_territory_id
      ))
    )
  )
$$;

create or replace function public.feedbacks_fill_hierarchy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare author public.profiles%rowtype;
begin
  select * into author from public.profiles where id = new.msr_id;
  if not found or author.role <> 'msr' then
    raise exception 'Le retour doit être associé à un profil MSR valide.';
  end if;
  new.manager_id := author.manager_id;
  new.territory_id := author.territory_id;
  if new.territory_id is null and author.manager_id is not null then
    select territory_id into new.territory_id from public.profiles where id = author.manager_id;
  end if;
  if new.doctor_id is not null and not exists (
    select 1 from public.msr_doctors
    where msr_id = new.msr_id and doctor_id = new.doctor_id
  ) then
    raise exception 'Ce médecin ne fait pas partie du portefeuille du MSR.';
  end if;
  return new;
end;
$$;

drop trigger if exists feedbacks_fill_hierarchy on public.feedbacks;
create trigger feedbacks_fill_hierarchy before insert on public.feedbacks
for each row execute function public.feedbacks_fill_hierarchy();

create or replace function public.audit_crm_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_data jsonb; new_data jsonb; entity_key text;
begin
  old_data := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  new_data := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  entity_key := coalesce(new_data ->> 'id', old_data ->> 'id',
    coalesce(new_data ->> 'doctor_id', old_data ->> 'doctor_id') || ':' ||
    coalesce(new_data ->> 'msr_id', old_data ->> 'msr_id'));
  insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
  values ((select auth.uid()), tg_table_name, entity_key, lower(tg_op),
    jsonb_build_object('before', old_data, 'after', new_data));
  return coalesce(new, old);
end;
$$;

drop trigger if exists audit_territories_changes on public.territories;
create trigger audit_territories_changes after insert or update or delete on public.territories
for each row execute function public.audit_crm_change();
drop trigger if exists audit_doctors_changes on public.doctors;
create trigger audit_doctors_changes after insert or update or delete on public.doctors
for each row execute function public.audit_crm_change();
drop trigger if exists audit_msr_doctors_changes on public.msr_doctors;
create trigger audit_msr_doctors_changes after insert or update or delete on public.msr_doctors
for each row execute function public.audit_crm_change();

alter table public.territories enable row level security;
alter table public.doctors enable row level security;
alter table public.msr_doctors enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists "Profiles are visible to their owner and privileged roles" on public.profiles;
drop policy if exists "CRM profiles are visible by hierarchy" on public.profiles;
create policy "CRM profiles are visible by hierarchy" on public.profiles
for select to authenticated using (public.can_read_profile(id));
drop policy if exists "Users can read permitted feedback" on public.feedbacks;
drop policy if exists "Feedback visibility follows portfolio hierarchy" on public.feedbacks;
create policy "Feedback visibility follows portfolio hierarchy" on public.feedbacks
for select to authenticated using (
  msr_id = (select auth.uid()) or public.is_manager_of(msr_id)
  or public.current_app_role() in ('marketing', 'admin')
  or (public.current_app_role() = 'pharmacovigilance' and adverse_event)
);
drop policy if exists "MSRs can create their own feedback" on public.feedbacks;
create policy "MSRs can create their own feedback" on public.feedbacks
for insert to authenticated with check (
  msr_id = (select auth.uid()) and public.current_app_role() = 'msr'
  and (doctor_id is null or public.in_my_portfolio(doctor_id))
);

drop policy if exists "Doctors are visible by portfolio or role" on public.doctors;
create policy "Doctors are visible by portfolio or role" on public.doctors
for select to authenticated using (public.can_read_doctor(id));
drop policy if exists "Admins manage doctors" on public.doctors;
create policy "Admins manage doctors" on public.doctors for all to authenticated
using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

drop policy if exists "Portfolios are visible by ownership or hierarchy" on public.msr_doctors;
create policy "Portfolios are visible by ownership or hierarchy" on public.msr_doctors
for select to authenticated using (
  msr_id = (select auth.uid()) or public.is_manager_of(msr_id)
  or public.current_app_role() in ('marketing', 'admin')
);
drop policy if exists "Admins manage portfolios" on public.msr_doctors;
create policy "Admins manage portfolios" on public.msr_doctors for all to authenticated
using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

drop policy if exists "Territories visible by assignment" on public.territories;
create policy "Territories visible by assignment" on public.territories
for select to authenticated using (public.can_read_territory(id));
drop policy if exists "Admins manage territories" on public.territories;
create policy "Admins manage territories" on public.territories for all to authenticated
using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
drop policy if exists "Admins read CRM audit log" on public.audit_log;
create policy "Admins read CRM audit log" on public.audit_log for select to authenticated
using (public.current_app_role() = 'admin');

grant execute on function public.is_manager_of(uuid), public.in_my_portfolio(uuid),
  public.can_read_profile(uuid), public.can_read_doctor(uuid),
  public.can_read_territory(uuid) to authenticated;
grant select on public.territories, public.doctors, public.msr_doctors to authenticated;
grant insert, update, delete on public.territories, public.doctors, public.msr_doctors to authenticated;
grant select on public.audit_log to authenticated;
grant select, insert, update, delete on public.territories, public.doctors,
  public.msr_doctors, public.audit_log to service_role;
grant select, insert, update on public.profiles, public.feedbacks to service_role;

drop view if exists public.v_doctor_coverage;
drop view if exists public.powerbi_feedback_overview;
drop view if exists public.powerbi_feedback_daily;
create view public.powerbi_feedback_overview with (security_invoker = true) as
select f.id as feedback_id, f.created_at, f.region, f.product_id,
  p.brand as product_brand, p.name as product_name, f.segment_id,
  s.name as therapeutic_segment, f.sentiment, f.needs_review, f.review_reasons,
  f.product_match_score, f.adverse_event, f.territory_id, t.name as territory_name,
  f.manager_id, manager.full_name as manager_name, f.msr_id, msr.full_name as msr_name,
  f.doctor_id, d.specialty as doctor_specialty, d.city as doctor_city,
  c.slug as category_slug, c.label_fr as category_label
from public.feedbacks f
left join public.products p on p.id = f.product_id
left join public.therapeutic_segments s on s.id = f.segment_id
left join public.territories t on t.id = f.territory_id
left join public.profiles manager on manager.id = f.manager_id
left join public.profiles msr on msr.id = f.msr_id
left join public.doctors d on d.id = f.doctor_id
left join public.feedback_categories fc on fc.feedback_id = f.id
left join public.categories c on c.id = fc.category_id;

create view public.powerbi_feedback_daily with (security_invoker = true) as
select date_trunc('day', f.created_at)::date as feedback_date, f.region,
  f.product_id, p.brand as product_brand, p.name as product_name, f.segment_id,
  s.name as therapeutic_segment, f.sentiment, f.territory_id, t.name as territory_name,
  f.manager_id, manager.full_name as manager_name, f.msr_id, msr.full_name as msr_name,
  f.doctor_id, d.specialty as doctor_specialty, d.city as doctor_city,
  count(*) as feedback_count,
  count(*) filter (where f.needs_review) as review_count,
  count(*) filter (where f.adverse_event) as adverse_event_count
from public.feedbacks f
left join public.products p on p.id = f.product_id
left join public.therapeutic_segments s on s.id = f.segment_id
left join public.territories t on t.id = f.territory_id
left join public.profiles manager on manager.id = f.manager_id
left join public.profiles msr on msr.id = f.msr_id
left join public.doctors d on d.id = f.doctor_id
group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17;

create view public.v_doctor_coverage with (security_invoker = true) as
select d.id as doctor_id, d.full_name, d.specialty as doctor_specialty,
  d.city as doctor_city, d.territory_id, t.name as territory_name,
  max(f.created_at) as last_feedback_at,
  count(f.id) filter (where f.created_at >= now() - interval '30 days') as feedback_count_30d,
  count(f.id) filter (where f.created_at >= now() - interval '90 days') as feedback_count_90d,
  count(f.id) filter (where f.needs_review) as flagged_feedback_count,
  count(f.id) as total_feedback_count,
  coalesce(round(
    100.0 * count(f.id) filter (where f.needs_review) / nullif(count(f.id), 0),
    1
  ), 0) as flagged_feedback_share,
  coalesce(string_agg(distinct p.brand, ', ') filter (
    where f.created_at >= now() - interval '90 days'), '') as top_products
from public.doctors d
left join public.territories t on t.id = d.territory_id
left join public.feedbacks f on f.doctor_id = d.id
left join public.products p on p.id = f.product_id
group by d.id, d.full_name, d.specialty, d.city, d.territory_id, t.name;

grant select on public.powerbi_feedback_overview, public.powerbi_feedback_daily,
  public.v_doctor_coverage to authenticated, powerbi_reader;
grant select (id, territory_id, manager_id, doctor_id) on public.feedbacks to powerbi_reader;
grant select (id, full_name, role, territory_id, manager_id) on public.profiles to powerbi_reader;
grant select (id, full_name, specialty, city, territory_id) on public.doctors to powerbi_reader;
grant select (id, name, kind, parent_id) on public.territories to powerbi_reader;
grant select on public.products, public.therapeutic_segments, public.categories,
  public.feedback_categories, public.msr_doctors to powerbi_reader;

drop policy if exists "Power BI reads CRM reporting dimensions" on public.profiles;
create policy "Power BI reads CRM reporting dimensions" on public.profiles
for select to powerbi_reader using (true);
drop policy if exists "Power BI reads doctors for reporting" on public.doctors;
create policy "Power BI reads doctors for reporting" on public.doctors
for select to powerbi_reader using (true);
drop policy if exists "Power BI reads territories for reporting" on public.territories;
create policy "Power BI reads territories for reporting" on public.territories
for select to powerbi_reader using (true);
drop policy if exists "Power BI reads portfolios for reporting" on public.msr_doctors;
create policy "Power BI reads portfolios for reporting" on public.msr_doctors
for select to powerbi_reader using (true);

revoke all on function public.feedbacks_fill_hierarchy() from public, anon, authenticated;
revoke all on function public.audit_crm_change() from public, anon, authenticated;

alter table public.insight_summaries
  add column if not exists territory_id uuid references public.territories(id) on delete set null,
  add column if not exists manager_id uuid references public.profiles(id) on delete set null,
  add column if not exists msr_id uuid references public.profiles(id) on delete set null,
  add column if not exists doctor_id uuid references public.doctors(id) on delete set null,
  add column if not exists doctor_specialty text;

create index if not exists insight_summaries_crm_scope_idx
  on public.insight_summaries (territory_id, manager_id, msr_id, doctor_id, period_start, period_end);

create or replace function public.admin_assign_msr_hierarchy(
  target_msr_id uuid,
  target_manager_id uuid,
  target_territory_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  msr_before jsonb;
  manager_before jsonb;
  affected_profile record;
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Seul un administrateur peut gérer les affectations.';
  end if;
  if not exists (select 1 from public.profiles where id = target_msr_id and role = 'msr') then
    raise exception 'Le profil MSR est introuvable.';
  end if;
  if not exists (select 1 from public.profiles where id = target_manager_id and role = 'manager') then
    raise exception 'Le profil manager est introuvable.';
  end if;
  if not exists (select 1 from public.territories where id = target_territory_id) then
    raise exception 'Le territoire est introuvable.';
  end if;

  select to_jsonb(profile) into msr_before
  from public.profiles as profile where id = target_msr_id;
  select to_jsonb(profile) into manager_before
  from public.profiles as profile where id = target_manager_id;
  update public.profiles set territory_id = target_territory_id where id = target_manager_id;
  for affected_profile in
    select id, to_jsonb(profile) as before_data
    from public.profiles as profile
    where manager_id = target_manager_id and id <> target_msr_id
  loop
    update public.profiles set territory_id = target_territory_id
    where id = affected_profile.id;
    insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
    values ((select auth.uid()), 'profile_assignment', affected_profile.id::text, 'update',
      jsonb_build_object('before', affected_profile.before_data, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = affected_profile.id
      )));
  end loop;
  update public.profiles
  set manager_id = target_manager_id, territory_id = target_territory_id
  where id = target_msr_id;

  insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
  values
    ((select auth.uid()), 'profile_assignment', target_msr_id::text, 'update',
      jsonb_build_object('before', msr_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_msr_id
      ))),
    ((select auth.uid()), 'manager_territory_assignment', target_manager_id::text, 'update',
      jsonb_build_object('before', manager_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_manager_id
      )));
end;
$$;

revoke all on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
from public, anon;
grant execute on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-images',
  'feedback-images',
  false,
  1000000,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Authors and admins read stored feedback images" on storage.objects;
create policy "Authors and admins read stored feedback images"
on storage.objects for select to authenticated
using (
  bucket_id = 'feedback-images'
  and (
    split_part(name, '/', 1) = (select auth.uid())::text
    or public.current_app_role() = 'admin'
  )
);
drop policy if exists "Authors and admins insert stored feedback images" on storage.objects;
create policy "Authors and admins insert stored feedback images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'feedback-images'
  and (
    split_part(name, '/', 1) = (select auth.uid())::text
    or public.current_app_role() = 'admin'
  )
);
drop policy if exists "Authors and admins delete stored feedback images" on storage.objects;
create policy "Authors and admins delete stored feedback images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'feedback-images'
  and (
    split_part(name, '/', 1) = (select auth.uid())::text
    or public.current_app_role() = 'admin'
  )
);
