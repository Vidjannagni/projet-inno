alter table public.insight_summaries
  add column if not exists territory_id uuid references public.territories(id) on delete set null,
  add column if not exists manager_id uuid references public.profiles(id) on delete set null,
  add column if not exists msr_id uuid references public.profiles(id) on delete set null,
  add column if not exists doctor_id uuid references public.doctors(id) on delete set null,
  add column if not exists doctor_specialty text;

create index if not exists insight_summaries_crm_scope_idx
  on public.insight_summaries (territory_id, manager_id, msr_id, doctor_id, period_start, period_end);
