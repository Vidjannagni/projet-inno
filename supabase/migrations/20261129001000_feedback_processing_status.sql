alter table public.feedbacks
add column processing_status text not null default 'completed'
check (processing_status in ('processing', 'completed', 'failed'));

create index feedbacks_processing_status_idx
on public.feedbacks (processing_status, created_at desc);
