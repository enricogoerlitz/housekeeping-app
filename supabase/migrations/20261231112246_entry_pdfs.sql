-- Spec 0238 "PDFs an Kalendereinträgen".
--
-- * meal_plan_entry_files: up to ten PDFs of a calendar entry (name, size). Synced, read only for the
--   API roles; written through attach_entry_file and remove_entry_file, so the limit holds with two
--   devices at once and no row stands without its file. The path is not stored, it follows from the
--   row: <household>/entries/<entry>/<file id>.pdf, so no row can name another household's file.
-- * Bucket household-documents: private, application/pdf, 10 MiB. A bucket of its own because photos are
--   backed up and PDFs are not (Enrico). Members read, upload and delete; no update.
-- * "Rückgängig": deleting an entry keeps its files in private.deletions (kind 'entry_files');
--   putting the entry back brings them back (the pattern of trips_keep_ratings, spec 0225), also
--   with restore_recipe, restore_restaurant and restore_activity.
-- * Removing takes only the row; the nightly sweep takes files no row and no snapshot names. It sends
--   them as "documents", and only when there are any: an older media-sweep refuses unknown keys.
-- * Deleting a household names and waits for its PDFs too.
-- Additive: a new table and bucket. Released app versions skip the unknown table.

-- ---------------------------------------------------------------------------------------------
-- Bucket household-documents
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('household-documents', 'household-documents', false, 10485760, '{application/pdf}')
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- The household of an object name in household-documents, or null if the name is not
-- <household_id>/entries/<entry id>/<file id>.pdf. Parses by regex before casting, so no name can
-- make a policy raise. Called by the storage.objects policies as the caller.
create function private.document_household_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/entries/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
      then split_part(p_name, '/', 1)::uuid
  end
$$;
revoke all on function private.document_household_id(text) from public, anon;
grant execute on function private.document_household_id(text) to authenticated;

create policy household_documents_select on storage.objects for select to authenticated
  using (
    bucket_id = 'household-documents'
    and private.document_household_id(name) in (select private.my_household_ids())
  );

create policy household_documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'household-documents'
    and private.document_household_id(name) in (select private.my_household_ids())
  );

create policy household_documents_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'household-documents'
    and private.document_household_id(name) in (select private.my_household_ids())
  );

-- ---------------------------------------------------------------------------------------------
-- meal_plan_entry_files
-- ---------------------------------------------------------------------------------------------

create table public.meal_plan_entry_files (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  entry_id uuid not null,
  name text not null
    constraint meal_plan_entry_files_name_valid check (
      char_length(name) between 1 and 200
      and name !~ '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  size_bytes integer not null
    constraint meal_plan_entry_files_size_bytes_valid check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_plan_entry_files_household_id_id_key unique (household_id, id),
  constraint meal_plan_entry_files_entry_fkey foreign key (household_id, entry_id)
    references public.meal_plan_entries (household_id, id) on delete cascade
);

create index meal_plan_entry_files_household_id_entry_id_idx
  on public.meal_plan_entry_files (household_id, entry_id);
create index meal_plan_entry_files_household_id_updated_at_idx
  on public.meal_plan_entry_files (household_id, updated_at);

grant select on public.meal_plan_entry_files to authenticated;
alter table public.meal_plan_entry_files enable row level security;
create policy meal_plan_entry_files_select on public.meal_plan_entry_files for select to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.meal_plan_entry_files');

create function private.entry_file_path(p_household_id uuid, p_entry_id uuid, p_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$ select p_household_id || '/entries/' || p_entry_id || '/' || p_id || '.pdf' $$;
revoke all on function private.entry_file_path(uuid, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- attach_entry_file, remove_entry_file
-- ---------------------------------------------------------------------------------------------

-- Puts an uploaded PDF at the entry. Fine when it is there already (a repeated call after a lost
-- answer). The lock on the entry lets one caller at a time count, so the eleventh is refused also
-- with two devices at once.
create function private.attach_entry_file(p_household_id uuid, p_entry_id uuid, p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_size integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  perform 1 from public.meal_plan_entries e
  where e.household_id = p_household_id and e.id = p_entry_id
  for no key update;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.meal_plan_entry_files f
             where f.household_id = p_household_id and f.entry_id = p_entry_id and f.id = p_id) then
    return;
  end if;
  select (o.metadata ->> 'size')::integer into v_size
  from storage.objects o
  where o.bucket_id = 'household-documents' and o.name = private.entry_file_path(p_household_id, p_entry_id, p_id);
  if not found then
    raise exception 'file_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.meal_plan_entry_files f
      where f.household_id = p_household_id and f.entry_id = p_entry_id) >= 10 then
    raise exception 'too_many_files' using errcode = 'P0001';
  end if;
  insert into public.meal_plan_entry_files (id, household_id, entry_id, name, size_bytes)
  values (p_id, p_household_id, p_entry_id, p_name, v_size);
end
$$;

-- Takes the PDF off its entry; false when it was not there. The file stays for "Rückgängig" and goes
-- with the nightly sweep.
create function private.remove_entry_file(p_household_id uuid, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  delete from public.meal_plan_entry_files f where f.household_id = p_household_id and f.id = p_id;
  return found;
end
$$;

create function public.attach_entry_file(household_id uuid, entry_id uuid, id uuid, name text)
returns void
language sql
set search_path = ''
as $$ select private.attach_entry_file($1, $2, $3, $4) $$;

create function public.remove_entry_file(household_id uuid, id uuid)
returns boolean
language sql
set search_path = ''
as $$ select private.remove_entry_file($1, $2) $$;

revoke all on function private.attach_entry_file(uuid, uuid, uuid, text) from public, anon;
revoke all on function private.remove_entry_file(uuid, uuid) from public, anon;
revoke all on function public.attach_entry_file(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.remove_entry_file(uuid, uuid) from public, anon;
grant execute on function private.attach_entry_file(uuid, uuid, uuid, text) to authenticated;
grant execute on function private.remove_entry_file(uuid, uuid) to authenticated;
grant execute on function public.attach_entry_file(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.remove_entry_file(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- "Rückgängig" of a deleted entry (AC-014)
-- ---------------------------------------------------------------------------------------------

alter table private.deletions
  drop constraint deletions_kind_known,
  add constraint deletions_kind_known
    check (kind in ('recipe', 'restaurant', 'activity', 'chore', 'visit', 'trip', 'trainings', 'entry_files'));

create function private.meal_plan_entries_keep_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_files jsonb;
begin
  -- An older snapshot never brings back what the entry no longer had.
  delete from private.deletions d
  where d.household_id = old.household_id and d.kind = 'entry_files' and d.target_id = old.id;
  select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size_bytes', f.size_bytes)) into v_files
  from public.meal_plan_entry_files f
  where f.household_id = old.household_id and f.entry_id = old.id;

  -- Not while the household itself goes, and only for a person who can undo it.
  if v_files is not null
     and exists (select 1 from public.households h where h.id = old.household_id)
     and exists (select 1 from public.household_members m
                 where m.household_id = old.household_id and m.profile_id = auth.uid()) then
    insert into private.deletions (household_id, kind, target_id, deleted_by, snapshot)
    values (old.household_id, 'entry_files', old.id, auth.uid(), jsonb_build_object('files', v_files));
  end if;
  return old;
end
$$;

create function private.meal_plan_entries_restore_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'entry_files' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
  returning d.snapshot into v_snapshot;
  if not found then
    return null;
  end if;
  insert into public.meal_plan_entry_files (id, household_id, entry_id, name, size_bytes)
  select x.id, new.household_id, new.id, x.name, x.size_bytes
  from jsonb_to_recordset(v_snapshot -> 'files') x (id uuid, name text, size_bytes integer)
  where exists (select 1 from storage.objects o
                where o.bucket_id = 'household-documents'
                  and o.name = private.entry_file_path(new.household_id, new.id, x.id));
  return null;
end
$$;

revoke all on function private.meal_plan_entries_keep_files() from public, anon, authenticated;
revoke all on function private.meal_plan_entries_restore_files() from public, anon, authenticated;

create trigger meal_plan_entries_keep_files before delete on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_keep_files();
create trigger meal_plan_entries_restore_files after insert on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_restore_files();

-- ---------------------------------------------------------------------------------------------
-- The nightly sweep (AC-015)
-- ---------------------------------------------------------------------------------------------

-- PDFs older than a day that no row and no restorable deletion names.
create function private.document_orphans(p_now timestamptz)
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'household-documents'
    and private.document_household_id(o.name) is not null
    and o.created_at < p_now - interval '1 day'
    and not exists (
      select 1 from public.meal_plan_entry_files f
      where f.household_id = private.document_household_id(o.name)
        and private.entry_file_path(f.household_id, f.entry_id, f.id) = o.name)
    and not exists (
      select 1 from private.deletions d
      cross join lateral jsonb_array_elements(d.snapshot -> 'files') x
      where d.household_id = private.document_household_id(o.name) and d.kind = 'entry_files'
        and private.entry_file_path(d.household_id, d.target_id, (x ->> 'id')::uuid) = o.name)
  order by o.created_at, o.name
  limit 500
$$;
revoke all on function private.document_orphans(timestamptz) from public, anon, authenticated;

-- Otherwise unchanged from 20261126144439: also hands over the unused PDFs.
CREATE OR REPLACE FUNCTION private.run_media_orphan_sweep(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_config record;
  v_names jsonb;
  v_videos jsonb;
  v_documents jsonb;
  v_body jsonb;
  v_timestamp text;
begin
  select * into v_config from private.media_sweep_config();
  if v_config.url is null or v_config.secret is null then
    raise warning 'media_sweep_not_configured';
    return 0;
  end if;

  select coalesce(jsonb_agg(n order by n), '[]') into v_names from private.media_orphans(p_now) n;
  select coalesce(jsonb_agg(n order by n), '[]') into v_videos from private.video_orphans(p_now) n;
  select coalesce(jsonb_agg(n order by n), '[]') into v_documents from private.document_orphans(p_now) n;
  if jsonb_array_length(v_names) + jsonb_array_length(v_videos) + jsonb_array_length(v_documents) = 0 then
    return 0;
  end if;

  v_body := jsonb_build_object('names', v_names, 'videos', v_videos);
  if jsonb_array_length(v_documents) > 0 then
    v_body := v_body || jsonb_build_object('documents', v_documents);
  end if;
  v_timestamp := extract(epoch from pg_catalog.clock_timestamp())::bigint::text;
  perform net.http_post(
    url := v_config.url,
    body := v_body,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sweep-timestamp', v_timestamp,
      'x-sweep-signature', encode(extensions.hmac(v_timestamp || '.' || v_body::text, v_config.secret, 'sha256'), 'hex')),
    timeout_milliseconds := 60000);
  return jsonb_array_length(v_names) + jsonb_array_length(v_videos) + jsonb_array_length(v_documents);
end
$function$;

-- ---------------------------------------------------------------------------------------------
-- Deleting a household: its PDFs too (AC-016)
-- ---------------------------------------------------------------------------------------------

-- Otherwise unchanged from 20261126144439.
CREATE OR REPLACE FUNCTION private.begin_household_deletion(p_household_id uuid)
 RETURNS SETOF text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id and m.profile_id = auth.uid()
  ) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members m where m.household_id = p_household_id) > 1 then
    raise exception 'not_last_member' using errcode = 'P0001';
  end if;
  perform private.close_household_for_deletion(p_household_id);

  return query
    select o.name from storage.objects o
    where o.bucket_id in ('household-media', 'household-videos', 'household-documents')
      and o.name like p_household_id::text || '/%'
    order by o.name;
end
$function$;

-- Otherwise unchanged from 20261128013509.
CREATE OR REPLACE FUNCTION private.delete_household(p_household_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  perform 1 from public.households h where h.id = p_household_id for update;

  if not exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id and m.profile_id = v_uid
  ) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members m where m.household_id = p_household_id) > 1 then
    raise exception 'not_last_member' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from storage.objects o
    where o.bucket_id in ('household-media', 'household-videos', 'household-documents')
      and o.name like p_household_id::text || '/%'
  ) then
    raise exception 'media_remaining' using errcode = 'P0001';
  end if;
  -- Spec 0066, REQ-010: the conversations in Foundry are deleted by the app first (ai-agent purge);
  -- spec 0067: also those of chats deleted without them (the log).
  if exists (select 1 from public.ai_chats c where c.household_id = p_household_id)
     or exists (select 1 from private.ai_chat_deletions d where d.household_id = p_household_id) then
    raise exception 'ai_chats_remaining' using errcode = 'P0001';
  end if;

  delete from public.households h where h.id = p_household_id;
  delete from public.deleted_records d where d.household_id = p_household_id;
end
$function$;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: meal_plan_entry_files after the entries
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''meal_plan_entries''';
begin
  if position('''meal_plan_entry_files''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the table list', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || ', ''meal_plan_entry_files''');
end
$$;
