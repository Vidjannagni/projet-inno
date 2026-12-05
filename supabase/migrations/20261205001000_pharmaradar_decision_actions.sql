create table if not exists public.decision_actions (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null unique references public.feedbacks(id) on delete cascade,
  priority text not null check (priority in ('critique', 'haute', 'opportunite')),
  title text not null,
  action text not null,
  created_at timestamptz not null default now()
);

create index if not exists decision_actions_priority_created_idx
  on public.decision_actions (priority, created_at desc);

alter table public.decision_actions enable row level security;

drop policy if exists "Marketing and admins read decision actions" on public.decision_actions;
create policy "Marketing and admins read decision actions"
  on public.decision_actions for select to authenticated
  using (public.current_app_role() in ('marketing', 'admin'));

grant select on public.decision_actions to authenticated;
