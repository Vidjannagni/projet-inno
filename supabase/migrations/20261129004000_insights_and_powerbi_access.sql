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
