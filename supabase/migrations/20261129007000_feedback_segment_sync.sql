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
