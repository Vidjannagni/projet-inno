create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum (
  'msr',
  'manager',
  'marketing',
  'pharmacovigilance',
  'admin'
);

create type public.feedback_source as enum ('voice', 'text');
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
