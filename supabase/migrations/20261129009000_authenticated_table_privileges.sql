grant select on public.profiles to authenticated;
grant select, insert on public.feedbacks to authenticated;
grant update (
  product_id,
  product_label_ai,
  doctor_specialty,
  objection_or_need,
  competitor_mentioned,
  sentiment,
  adverse_event_excerpt,
  needs_review,
  reviewed_by,
  reviewed_at
) on public.feedbacks to authenticated;
grant select, insert, delete on public.feedback_categories to authenticated;
grant select on public.alerts to authenticated;
grant select, insert on public.feedback_corrections to authenticated;
grant select, insert on public.insight_summaries to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
