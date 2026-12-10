-- Spec 0109: comments of members who left the household. Leaving sets item_comments.author_id to
-- null (item_comments_author_fkey, on delete set null); the comment stays visible as "Ehemaliges
-- Mitglied". Until now nobody could delete such a comment. Now every current member of the household
-- may delete it; an own comment stays deletable only by its author, and editing stays the author's
-- alone (item_comments_update unchanged). Additive: only the delete policy changes.

drop policy item_comments_delete on public.item_comments;
create policy item_comments_delete on public.item_comments for delete to authenticated
  using (
    household_id in (select private.my_household_ids())
    and (author_id = (select auth.uid()) or author_id is null)
  );
