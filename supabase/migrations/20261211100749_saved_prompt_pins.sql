-- Spec 0146: pinned prompts of the AI Agent, per person. Additive only (30-database).
--
-- * saved_prompt_pins: one row per member and saved prompt she pinned; created_at is when. Each
--   member reads, inserts and deletes only her own rows (Entscheidung 4); there is nothing to update.
--   Deleting the prompt or removing the member deletes the pin (with a tombstone prompt_id:member_id).
-- * set_saved_prompt_pin(prompt_id, pinned): security invoker, so the policies decide; it only looks
--   up the prompt's household under RLS. Idempotent: pinning again keeps the first time.
-- * sync_pull: saved_prompt_pins added after saved_prompts in the definition that is live, instead of
--   a new full definition (Entscheidung 8): the collect branch feat/sport redefines sync_pull with
--   its own tables, and whichever lands first, both lists survive.

-- ---------------------------------------------------------------------------------------------
-- saved_prompt_pins
-- ---------------------------------------------------------------------------------------------

create table public.saved_prompt_pins (
  household_id uuid not null references public.households (id) on delete cascade,
  prompt_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (household_id, prompt_id, member_id),
  constraint saved_prompt_pins_prompt_fkey foreign key (household_id, prompt_id)
    references public.saved_prompts (household_id, id) on delete cascade,
  constraint saved_prompt_pins_member_fkey foreign key (household_id, member_id)
    references public.household_members (household_id, profile_id) on delete cascade
);

create index saved_prompt_pins_household_id_updated_at_idx
  on public.saved_prompt_pins (household_id, updated_at);
create index saved_prompt_pins_household_id_member_id_idx
  on public.saved_prompt_pins (household_id, member_id);

alter table public.saved_prompt_pins enable row level security;
grant select, delete on public.saved_prompt_pins to authenticated;
grant insert (household_id, prompt_id, member_id) on public.saved_prompt_pins to authenticated;

create policy saved_prompt_pins_select on public.saved_prompt_pins for select to authenticated
  using (member_id = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy saved_prompt_pins_insert on public.saved_prompt_pins for insert to authenticated
  with check (member_id = (select auth.uid()) and household_id in (select private.my_household_ids()));
-- No update grant: a pin has nothing to change. The policy keeps the rule complete all the same.
create policy saved_prompt_pins_update on public.saved_prompt_pins for update to authenticated
  using (false) with check (false);
create policy saved_prompt_pins_delete on public.saved_prompt_pins for delete to authenticated
  using (member_id = (select auth.uid()) and household_id in (select private.my_household_ids()));

select private.attach_sync_triggers('public.saved_prompt_pins', array['prompt_id', 'member_id']);

-- ---------------------------------------------------------------------------------------------
-- set_saved_prompt_pin
-- ---------------------------------------------------------------------------------------------

-- Pins (true) or unpins (false) a saved prompt of the caller's household for the caller. A prompt
-- she cannot see (another household, deleted, no prompt at all) is prompt_not_found.
create function public.set_saved_prompt_pin(prompt_id uuid, pinned boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if pinned is null then
    raise exception 'invalid_pinned' using errcode = '22023';
  end if;
  select p.household_id into v_household_id
  from public.saved_prompts p
  where p.id = set_saved_prompt_pin.prompt_id;
  if v_household_id is null then
    raise exception 'prompt_not_found' using errcode = 'P0002';
  end if;
  if pinned then
    insert into public.saved_prompt_pins (household_id, prompt_id, member_id)
    values (v_household_id, set_saved_prompt_pin.prompt_id, auth.uid())
    on conflict do nothing;
  else
    delete from public.saved_prompt_pins p
    where p.household_id = v_household_id
      and p.prompt_id = set_saved_prompt_pin.prompt_id
      and p.member_id = auth.uid();
  end if;
end
$$;

revoke all on function public.set_saved_prompt_pin(uuid, boolean) from public, anon;
grant execute on function public.set_saved_prompt_pin(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: saved_prompt_pins after saved_prompts
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''saved_prompts'',';
begin
  if position('''saved_prompt_pins''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the table list', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || ' ''saved_prompt_pins'',');
end
$$;
