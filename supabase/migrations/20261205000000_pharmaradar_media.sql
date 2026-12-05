alter table public.feedbacks
  add column if not exists audio_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-media',
  'feedback-media',
  false,
  4194304,
  array['audio/webm', 'audio/mp4', 'audio/m4a', 'audio/mpeg', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.media_access_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  media_kind text not null check (media_kind in ('audio', 'image')),
  action text not null check (action in ('download')),
  created_at timestamptz not null default now()
);

create index if not exists media_access_log_feedback_created_idx
  on public.media_access_log (feedback_id, created_at desc);
create index if not exists feedbacks_audio_path_idx
  on public.feedbacks (audio_path)
  where audio_path is not null;

alter table public.media_access_log enable row level security;

drop policy if exists "Marketing and admins read media access log" on public.media_access_log;
create policy "Marketing and admins read media access log"
  on public.media_access_log for select to authenticated
  using (public.current_app_role() in ('marketing', 'admin'));

grant select on public.media_access_log to authenticated;
