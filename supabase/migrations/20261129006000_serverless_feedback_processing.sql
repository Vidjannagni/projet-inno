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
