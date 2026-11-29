alter type public.feedback_source add value if not exists 'photo';
alter type public.feedback_source add value if not exists 'mixed';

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
  add column if not exists manager_id uuid references public.profiles(id) on delete set null,
  add column if not exists document_extraction jsonb,
  add column if not exists document_image_paths text[] not null default '{}';

alter table public.feedbacks
  drop constraint if exists feedback_review_reasons_allowed;
alter table public.feedbacks
  add constraint feedback_review_reasons_allowed check (
    review_reasons <@ array[
      'low_confidence',
      'product_unmatched',
      'product_ambiguous',
      'no_category',
      'document_unreadable'
    ]::text[]
  );

create index if not exists feedbacks_doctor_created_idx
  on public.feedbacks (doctor_id, created_at desc);
create index if not exists feedbacks_territory_created_idx
  on public.feedbacks (territory_id, created_at desc);
create index if not exists feedbacks_manager_idx
  on public.feedbacks (manager_id);
create index if not exists msr_doctors_msr_idx on public.msr_doctors (msr_id);
create index if not exists doctors_territory_active_idx
  on public.doctors (territory_id, is_active);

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
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as manager
    join public.profiles as member on member.id = target_msr_id
    where manager.id = (select auth.uid())
      and manager.role = 'manager'
      and (
        member.manager_id = manager.id
        or (
          manager.territory_id is not null
          and member.territory_id = manager.territory_id
        )
      )
  )
$$;

create or replace function public.in_my_portfolio(target_doctor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as viewer
    join public.msr_doctors as portfolio on portfolio.msr_id = viewer.id
    where viewer.id = (select auth.uid())
      and viewer.role = 'msr'
      and portfolio.doctor_id = target_doctor_id
  )
$$;

create or replace function public.can_read_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as viewer
    join public.profiles as target on target.id = target_profile_id
    where viewer.id = (select auth.uid())
      and (
        viewer.id = target.id
        or viewer.role in ('marketing', 'admin')
        or (
          viewer.role = 'msr'
          and target.id = viewer.manager_id
        )
        or (
          viewer.role = 'manager'
          and (
            target.manager_id = viewer.id
            or (
              viewer.territory_id is not null
              and target.territory_id = viewer.territory_id
            )
          )
        )
      )
  )
$$;

create or replace function public.can_read_doctor(target_doctor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doctors as doctor
    join public.profiles as viewer on viewer.id = (select auth.uid())
    where doctor.id = target_doctor_id
      and (
        viewer.role in ('marketing', 'admin')
        or public.in_my_portfolio(doctor.id)
        or (
          viewer.role = 'manager'
          and (
            doctor.territory_id = viewer.territory_id
            or exists (
              select 1
              from public.msr_doctors as portfolio
              join public.profiles as msr on msr.id = portfolio.msr_id
              where portfolio.doctor_id = doctor.id
                and public.is_manager_of(msr.id)
            )
          )
        )
        or (
          viewer.role = 'pharmacovigilance'
          and exists (
            select 1
            from public.feedbacks as feedback
            join public.alerts as alert on alert.feedback_id = feedback.id
            where feedback.doctor_id = doctor.id
          )
        )
      )
  )
$$;

create or replace function public.can_read_territory(target_territory_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as viewer
    where viewer.id = (select auth.uid())
      and (
        viewer.role in ('marketing', 'admin')
        or viewer.territory_id = target_territory_id
        or (
          viewer.role = 'msr'
          and exists (
            select 1 from public.profiles as manager
            where manager.id = viewer.manager_id
              and manager.territory_id = target_territory_id
          )
        )
      )
  )
$$;

create or replace function public.feedbacks_fill_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author public.profiles%rowtype;
begin
  select * into author
  from public.profiles
  where id = new.msr_id;

  if not found or author.role <> 'msr' then
    raise exception 'Le retour doit être associé à un profil MSR valide.';
  end if;

  new.manager_id := author.manager_id;
  new.territory_id := author.territory_id;
  if new.territory_id is null and author.manager_id is not null then
    select territory_id into new.territory_id
    from public.profiles
    where id = author.manager_id;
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
create trigger feedbacks_fill_hierarchy
before insert on public.feedbacks
for each row execute function public.feedbacks_fill_hierarchy();

create or replace function public.audit_crm_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_data jsonb;
  new_data jsonb;
  entity_key text;
begin
  old_data := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  new_data := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  entity_key := coalesce(new_data ->> 'id', old_data ->> 'id',
    coalesce(new_data ->> 'doctor_id', old_data ->> 'doctor_id') || ':' ||
    coalesce(new_data ->> 'msr_id', old_data ->> 'msr_id'));
  insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
  values (
    (select auth.uid()),
    tg_table_name,
    entity_key,
    lower(tg_op),
    jsonb_build_object('before', old_data, 'after', new_data)
  );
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
  msr_id = (select auth.uid())
  or public.is_manager_of(msr_id)
  or public.current_app_role() = 'marketing'
  or (
    public.current_app_role() = 'pharmacovigilance'
    and adverse_event
  )
  or public.current_app_role() = 'admin'
);

drop policy if exists "MSRs can create their own feedback" on public.feedbacks;
create policy "MSRs can create their own feedback" on public.feedbacks
for insert to authenticated with check (
  msr_id = (select auth.uid())
  and public.current_app_role() = 'msr'
  and (doctor_id is null or public.in_my_portfolio(doctor_id))
);

drop policy if exists "Doctors are visible by portfolio or role" on public.doctors;
create policy "Doctors are visible by portfolio or role" on public.doctors
for select to authenticated using (public.can_read_doctor(id));
drop policy if exists "Admins manage doctors" on public.doctors;
create policy "Admins manage doctors" on public.doctors
for all to authenticated using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "Portfolios are visible by ownership or hierarchy" on public.msr_doctors;
create policy "Portfolios are visible by ownership or hierarchy" on public.msr_doctors
for select to authenticated using (
  msr_id = (select auth.uid())
  or public.is_manager_of(msr_id)
  or public.current_app_role() in ('marketing', 'admin')
);
drop policy if exists "Admins manage portfolios" on public.msr_doctors;
create policy "Admins manage portfolios" on public.msr_doctors
for all to authenticated using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "Territories visible by assignment" on public.territories;
create policy "Territories visible by assignment" on public.territories
for select to authenticated using (public.can_read_territory(id));
drop policy if exists "Admins manage territories" on public.territories;
create policy "Admins manage territories" on public.territories
for all to authenticated using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "Admins read CRM audit log" on public.audit_log;
create policy "Admins read CRM audit log" on public.audit_log
for select to authenticated using (public.current_app_role() = 'admin');

grant execute on function public.is_manager_of(uuid) to authenticated;
grant execute on function public.in_my_portfolio(uuid) to authenticated;
grant execute on function public.can_read_profile(uuid) to authenticated;
grant execute on function public.can_read_doctor(uuid) to authenticated;
grant execute on function public.can_read_territory(uuid) to authenticated;
grant select on public.territories, public.doctors, public.msr_doctors to authenticated;
grant insert, update, delete on public.territories, public.doctors, public.msr_doctors to authenticated;
grant select on public.audit_log to authenticated;
grant select, insert, update, delete on public.territories, public.doctors,
  public.msr_doctors, public.audit_log to service_role;
grant select, insert, update on public.profiles, public.feedbacks to service_role;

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

drop view if exists public.v_doctor_coverage;
drop view if exists public.powerbi_feedback_overview;
drop view if exists public.powerbi_feedback_daily;

create view public.powerbi_feedback_overview with (security_invoker = true) as
select
  f.id as feedback_id, f.created_at, f.region, f.product_id,
  p.brand as product_brand, p.name as product_name, f.segment_id,
  s.name as therapeutic_segment, f.sentiment, f.needs_review,
  f.review_reasons, f.product_match_score, f.adverse_event,
  f.territory_id, t.name as territory_name, f.manager_id,
  manager.full_name as manager_name, f.msr_id, msr.full_name as msr_name,
  f.doctor_id, d.specialty as doctor_specialty, d.city as doctor_city,
  c.slug as category_slug, c.label_fr as category_label
from public.feedbacks as f
left join public.products as p on p.id = f.product_id
left join public.therapeutic_segments as s on s.id = f.segment_id
left join public.territories as t on t.id = f.territory_id
left join public.profiles as manager on manager.id = f.manager_id
left join public.profiles as msr on msr.id = f.msr_id
left join public.doctors as d on d.id = f.doctor_id
left join public.feedback_categories as fc on fc.feedback_id = f.id
left join public.categories as c on c.id = fc.category_id;

create view public.powerbi_feedback_daily with (security_invoker = true) as
select
  date_trunc('day', f.created_at)::date as feedback_date,
  f.region, f.product_id, p.brand as product_brand, p.name as product_name,
  f.segment_id, s.name as therapeutic_segment, f.sentiment,
  f.territory_id, t.name as territory_name, f.manager_id,
  manager.full_name as manager_name, f.msr_id, msr.full_name as msr_name,
  f.doctor_id, d.specialty as doctor_specialty, d.city as doctor_city,
  count(*) as feedback_count,
  count(*) filter (where f.needs_review) as review_count,
  count(*) filter (where f.adverse_event) as adverse_event_count
from public.feedbacks as f
left join public.products as p on p.id = f.product_id
left join public.therapeutic_segments as s on s.id = f.segment_id
left join public.territories as t on t.id = f.territory_id
left join public.profiles as manager on manager.id = f.manager_id
left join public.profiles as msr on msr.id = f.msr_id
left join public.doctors as d on d.id = f.doctor_id
group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17;

create view public.v_doctor_coverage with (security_invoker = true) as
select
  d.id as doctor_id, d.full_name, d.specialty as doctor_specialty, d.city as doctor_city,
  d.territory_id, t.name as territory_name,
  max(f.created_at) as last_feedback_at,
  count(f.id) filter (where f.created_at >= now() - interval '30 days') as feedback_count_30d,
  count(f.id) filter (where f.created_at >= now() - interval '90 days') as feedback_count_90d,
  count(f.id) filter (where f.needs_review) as flagged_feedback_count,
  count(f.id) as total_feedback_count,
  coalesce(
    round(
      100.0 * count(f.id) filter (where f.needs_review) / nullif(count(f.id), 0),
      1
    ),
    0
  ) as flagged_feedback_share,
  coalesce(
    string_agg(distinct p.brand, ', ') filter (where f.created_at >= now() - interval '90 days'),
    ''
  ) as top_products
from public.doctors as d
left join public.territories as t on t.id = d.territory_id
left join public.feedbacks as f on f.doctor_id = d.id
left join public.products as p on p.id = f.product_id
group by d.id, d.full_name, d.specialty, d.city, d.territory_id, t.name;

grant select on public.powerbi_feedback_overview, public.powerbi_feedback_daily,
  public.v_doctor_coverage to authenticated, powerbi_reader;
grant select (id, territory_id, manager_id, doctor_id) on public.feedbacks to powerbi_reader;
grant select (id, full_name, role, territory_id, manager_id) on public.profiles to powerbi_reader;
grant select (id, full_name, specialty, city, territory_id) on public.doctors to powerbi_reader;
grant select (id, name, kind, parent_id) on public.territories to powerbi_reader;
grant select on public.products, public.therapeutic_segments, public.categories,
  public.feedback_categories to powerbi_reader;
grant select on public.msr_doctors to powerbi_reader;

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
  if not exists (
    select 1 from public.profiles
    where id = target_msr_id and role = 'msr'
  ) then
    raise exception 'Le profil MSR est introuvable.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = target_manager_id and role = 'manager'
  ) then
    raise exception 'Le profil manager est introuvable.';
  end if;
  if not exists (
    select 1 from public.territories where id = target_territory_id
  ) then
    raise exception 'Le territoire est introuvable.';
  end if;

  select to_jsonb(profile) into msr_before
  from public.profiles as profile where id = target_msr_id;
  select to_jsonb(profile) into manager_before
  from public.profiles as profile where id = target_manager_id;

  update public.profiles
  set territory_id = target_territory_id
  where id = target_manager_id;
  for affected_profile in
    select id, to_jsonb(profile) as before_data
    from public.profiles as profile
    where manager_id = target_manager_id and id <> target_msr_id
  loop
    update public.profiles set territory_id = target_territory_id
    where id = affected_profile.id;
    insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
    values (
      (select auth.uid()),
      'profile_assignment',
      affected_profile.id::text,
      'update',
      jsonb_build_object('before', affected_profile.before_data, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = affected_profile.id
      ))
    );
  end loop;
  update public.profiles
  set manager_id = target_manager_id, territory_id = target_territory_id
  where id = target_msr_id;

  insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
  values
    (
      (select auth.uid()),
      'profile_assignment',
      target_msr_id::text,
      'update',
      jsonb_build_object('before', msr_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_msr_id
      ))
    ),
    (
      (select auth.uid()),
      'manager_territory_assignment',
      target_manager_id::text,
      'update',
      jsonb_build_object('before', manager_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_manager_id
      ))
    );
end;
$$;

revoke all on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
from public, anon;
grant execute on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
to authenticated;
