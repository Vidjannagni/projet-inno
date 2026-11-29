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
      'no_category'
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
