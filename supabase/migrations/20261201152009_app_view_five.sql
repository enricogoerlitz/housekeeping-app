-- Spec 0069, REQ-004/REQ-010 (AC-035, AC-036): five views of the app instead of two. "ai_first" stays
-- "AI First 1"; "ai_first_2", "ai_second_1" and "ai_second_2" are new. Additive: 2026.11.7 maps an
-- unknown value to "Normal" (mapping.ts) and only ever writes "normal" or "ai_first".

alter table public.notification_settings
  drop constraint notification_settings_app_view_valid,
  add constraint notification_settings_app_view_valid
    check (app_view in ('normal', 'ai_first', 'ai_first_2', 'ai_second_1', 'ai_second_2'));

create or replace function private.set_app_view(p_view text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_view is null
     or p_view not in ('normal', 'ai_first', 'ai_first_2', 'ai_second_1', 'ai_second_2') then
    raise exception 'invalid_view' using errcode = '22023';
  end if;
  update public.notification_settings s
  set app_view = p_view
  where s.member_id = (select auth.uid())
    and s.household_id in (select private.my_household_ids());
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;
