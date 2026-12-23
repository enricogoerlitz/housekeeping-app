-- Spec 0222 "Konto löschen": a signed-in person deletes her own account. One transaction: her own
-- rows, her memberships (like "Haushalt verlassen") and at last the user, whose profile and sessions
-- go with it (on delete cascade). The app deletes before, on their existing paths, what the
-- database cannot reach: her KI-Agent chats (Foundry) and the households only she is in (files,
-- Foundry); while one of either is left, this refuses and changes nothing.
--
-- p_expected_profile_id only checks: the tabs of a browser share one session, so the person may have
-- changed since the app asked. Who is deleted always comes from auth.uid().
create function private.delete_account(p_expected_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_household_ids uuid[];
  v_household_id uuid;
  v_existed boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_expected_profile_id is distinct from v_uid then
    raise exception 'wrong_person' using errcode = '42501';
  end if;

  -- The profile first: a household she creates or joins meanwhile references it and waits. Then
  -- her households in one order, so two members deleting their accounts go one after the other and
  -- the second one finds herself alone.
  perform 1 from public.profiles p where p.id = v_uid for update;
  v_existed := found;
  perform 1 from public.households h
  where h.id in (select m.household_id from public.household_members m where m.profile_id = v_uid)
  order by h.id
  for update;
  v_household_ids := array(select m.household_id from public.household_members m where m.profile_id = v_uid);

  if exists (
    select 1 from unnest(v_household_ids) as own (id)
    where not exists (
      select 1 from public.household_members m where m.household_id = own.id and m.profile_id <> v_uid
    )
  ) then
    raise exception 'household_remaining' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.ai_chats c where c.household_id = any (v_household_ids) and c.created_by = v_uid
  ) then
    raise exception 'ai_chats_remaining' using errcode = 'P0001';
  end if;

  -- What leaving a household keeps as "Ehemaliges Mitglied" but describes only her (health data).
  delete from public.workouts w where w.member_id = v_uid;
  delete from public.weight_entries e where e.member_id = v_uid;
  delete from public.body_profiles b where b.member_id = v_uid;
  delete from public.sport_goals g where g.member_id = v_uid;
  -- Her "Rückgängig" of the last hour, and the open invitations to her address.
  delete from private.deletions d where d.deleted_by = v_uid;
  delete from public.household_invitations i
  where i.email = (select p.email from public.profiles p where p.id = v_uid);

  foreach v_household_id in array v_household_ids loop
    perform private.remove_member(v_household_id, v_uid);
  end loop;

  -- The sign-in log of Supabase Auth holds her name and address; an unfinished sign-in may hold her
  -- Google tokens and has no foreign key to the user.
  delete from auth.audit_log_entries a where a.payload ->> 'actor_id' = v_uid::text;
  delete from auth.flow_state f where f.user_id = v_uid;
  delete from auth.users u where u.id = v_uid;
  -- Row level security is on for these tables: a role it applied to would delete nothing, silently.
  if v_existed and not found then
    raise exception 'account_not_deleted' using errcode = 'P0001';
  end if;
end
$$;

revoke all on function private.delete_account(uuid) from public, anon;
grant execute on function private.delete_account(uuid) to authenticated;

create function public.delete_account(expected_profile_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.delete_account($1) $$;

revoke all on function public.delete_account(uuid) from public, anon;
grant execute on function public.delete_account(uuid) to authenticated;
