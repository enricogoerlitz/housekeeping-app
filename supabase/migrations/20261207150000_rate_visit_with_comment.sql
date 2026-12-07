-- Spec 0098, REQ-002 (Vorschau-Feedback 07.12.): stars and comment of a visit in one call, so one
-- transaction: the comment can no longer be lost when the page reloads between two calls. Additive
-- only: set_visit_rating, set_visit_comment and rate_occurrence stay for released app versions.
--
-- * rate_visit_with_comment: private.set_visit_rating, then private.set_visit_comment (empty clears).
-- * rate_occurrence_with_comment: "Übernehmen" of a Termin (apply_changes), stars and comment.
-- Both security invoker; the private functions they call check membership, the visit and the caller.

create function public.rate_visit_with_comment(
  entry_id uuid, stars numeric, kind text, target_id uuid, comment text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.set_visit_rating(entry_id, stars, kind, target_id);
  perform private.set_visit_comment(entry_id, comment);
end
$$;

create function public.rate_occurrence_with_comment(
  p_household_id uuid, p_ops jsonb, p_entry_id uuid, p_stars numeric, p_kind text, p_target_id uuid,
  p_comment text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.apply_changes(p_household_id, p_ops);
  perform private.set_visit_rating(p_entry_id, p_stars, p_kind, p_target_id);
  perform private.set_visit_comment(p_entry_id, p_comment);
end
$$;

revoke all on function public.rate_visit_with_comment(uuid, numeric, text, uuid, text) from public, anon;
revoke all on function public.rate_occurrence_with_comment(uuid, jsonb, uuid, numeric, text, uuid, text)
  from public, anon;
grant execute on function public.rate_visit_with_comment(uuid, numeric, text, uuid, text) to authenticated;
grant execute on function public.rate_occurrence_with_comment(uuid, jsonb, uuid, numeric, text, uuid, text)
  to authenticated;
