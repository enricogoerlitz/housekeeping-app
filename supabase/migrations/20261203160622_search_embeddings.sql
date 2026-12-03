-- Spec 0078 (semantic search of the AI agent, ADR-0022). Critical path: extension `vector`, a private
-- table and the functions the edge function calls as the person. Additive only.
--
-- * private.search_embeddings: one vector per recipe, restaurant and activity. Server-owned like
--   ai_usage: RLS on, no policies, no grants, no sync, no triggers. Writing it touches no synced row,
--   so no device loads anything again and nothing can start a loop.
-- * An entry is stale when its text (built here, by its hash) or the model differs from what was
--   embedded. There is no trigger and no job: the edge functions claim stale entries, embed them
--   and store the vectors.
-- * A claim holds for two minutes and is bound to the hash of the text; its time is the token that
--   only the call which made it knows, so a call that comes back late stores nothing.

create extension if not exists vector with schema extensions;

create table private.search_embeddings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  recipe_id uuid,
  restaurant_id uuid,
  activity_id uuid,
  /** Of the text the vector was made from. */
  text_hash text,
  embedding extensions.halfvec(1536),
  model text,
  embedded_at timestamptz,
  claimed_at timestamptz,
  /** The text of the last claim; `attempts` counts its tries. */
  claimed_hash text,
  attempts smallint not null default 0,
  last_error text,
  constraint search_embeddings_one_entry check (num_nonnulls(recipe_id, restaurant_id, activity_id) = 1),
  constraint search_embeddings_embedded check (embedding is null or (text_hash is not null and model is not null)),
  constraint search_embeddings_recipe_key unique (household_id, recipe_id),
  constraint search_embeddings_restaurant_key unique (household_id, restaurant_id),
  constraint search_embeddings_activity_key unique (household_id, activity_id),
  constraint search_embeddings_recipe_fkey foreign key (household_id, recipe_id)
    references public.recipes (household_id, id) on delete cascade,
  constraint search_embeddings_restaurant_fkey foreign key (household_id, restaurant_id)
    references public.restaurants (household_id, id) on delete cascade,
  constraint search_embeddings_activity_fkey foreign key (household_id, activity_id)
    references public.activities (household_id, id) on delete cascade
);

alter table private.search_embeddings enable row level security;
revoke all on private.search_embeddings from public, anon, authenticated;

-- The text of every entry of a household. Called only by the functions below, which check the
-- caller first. Changing a text here makes every entry stale once (about 3 cents per 1,000).
create function private.search_texts(p_household_id uuid)
returns table (kind text, entry_id uuid, content text, text_hash text)
language sql
stable
set search_path = ''
as $$
  with ingredient_names as (
    select i.recipe_id, string_agg(i.name, ', ' order by i.position) as names
    from (
      select r.id as recipe_id, a.name, min(e.position) as position
      from public.recipes r
      cross join lateral jsonb_array_elements(r.ingredients) with ordinality as e (value, position)
      join public.articles a
        on a.household_id = r.household_id and a.id = (e.value ->> 'articleId')::uuid
      where r.household_id = p_household_id
      group by r.id, a.name
    ) i
    group by i.recipe_id
  ),
  texts as (
    select r.kind, r.id as entry_id, concat_ws(E'\n',
      case r.kind when 'collection' then 'Sammlung: ' else 'Rezept: ' end || r.title,
      nullif(btrim(r.description), ''),
      'Gang: ' || case r.course
        when 'breakfast' then 'Frühstück' when 'main' then 'Hauptgericht' when 'side' then 'Beilage'
        when 'dessert' then 'Dessert' when 'snack' then 'Snack' when 'drink' then 'Getränk' end,
      'Küche: ' || nullif(btrim(r.cuisine), ''),
      'Schlagworte: ' || nullif(array_to_string(r.tags, ', '), ''),
      'Dauer: ' || r.total_minutes || ' Minuten',
      'Zutaten: ' || n.names,
      'Varianten: ' || (select string_agg(v.value ->> 'name', ', ' order by v.position)
                        from jsonb_array_elements(r.variants) with ordinality as v (value, position)),
      'Notizen: ' || nullif(btrim(r.notes), '')) as content
    from public.recipes r
    left join ingredient_names n on n.recipe_id = r.id
    where r.household_id = p_household_id
    union all
    select 'restaurant', r.id, concat_ws(E'\n',
      'Restaurant: ' || r.name,
      'Küche: ' || nullif(btrim(r.cuisine), ''),
      'Schlagworte: ' || nullif(array_to_string(r.tags, ', '), ''),
      'Preis: ' || case r.price_level
        when 1 then 'günstig' when 2 then 'mittel' when 3 then 'gehoben' when 4 then 'teuer' end,
      'Notizen: ' || nullif(btrim(r.notes), ''),
      'Ort: ' || nullif(btrim(r.address), ''))
    from public.restaurants r
    where r.household_id = p_household_id
    union all
    select 'activity', a.id, concat_ws(E'\n',
      'Aktivität: ' || a.name,
      'Art: ' || k.name,
      nullif(btrim(a.description), ''),
      'Ort: ' || nullif(concat_ws(', ', nullif(btrim(a.place_name), ''), nullif(btrim(a.address), '')), ''))
    from public.activities a
    left join public.activity_kinds k on k.household_id = a.household_id and k.id = a.kind_id
    where a.household_id = p_household_id
  )
  -- 6,000 characters stay below the model's 8,191 tokens for any usual text.
  select t.kind, t.entry_id, left(t.content, 6000),
         encode(sha256(convert_to(left(t.content, 6000), 'UTF8')), 'hex')
  from texts t
$$;

-- The caller is a member of the household and the model's name is one.
create function private.check_search_caller(p_household_id uuid, p_model text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null or p_household_id not in (select private.my_household_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_model is null or char_length(p_model) not between 1 and 100 then
    raise exception 'invalid_model' using errcode = '22023';
  end if;
end
$$;

-- Reserves up to p_limit (at most 200) stale entries and returns their texts. What another call
-- reserved in the last two minutes is left out, also while both run at once (skip locked). Three
-- tries per text; p_retry (the person's button) starts them anew.
create function private.claim_search_embeddings(p_household_id uuid, p_model text, p_limit integer, p_retry boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_claimed jsonb;
begin
  perform private.check_search_caller(p_household_id, p_model);

  -- A row for every entry, in one order, so two calls cannot wait for each other.
  insert into private.search_embeddings (household_id, recipe_id)
  select r.household_id, r.id from public.recipes r
  where r.household_id = p_household_id
    and not exists (select 1 from private.search_embeddings e where e.household_id = r.household_id and e.recipe_id = r.id)
  order by r.id
  on conflict do nothing;
  insert into private.search_embeddings (household_id, restaurant_id)
  select r.household_id, r.id from public.restaurants r
  where r.household_id = p_household_id
    and not exists (select 1 from private.search_embeddings e where e.household_id = r.household_id and e.restaurant_id = r.id)
  order by r.id
  on conflict do nothing;
  insert into private.search_embeddings (household_id, activity_id)
  select a.household_id, a.id from public.activities a
  where a.household_id = p_household_id
    and not exists (select 1 from private.search_embeddings e where e.household_id = a.household_id and e.activity_id = a.id)
  order by a.id
  on conflict do nothing;

  with texts as materialized (
    select t.entry_id, t.content, t.text_hash from private.search_texts(p_household_id) t
  ),
  due as (
    select e.id, t.content, t.text_hash
    from private.search_embeddings e
    join texts t on t.entry_id = coalesce(e.recipe_id, e.restaurant_id, e.activity_id)
    where e.household_id = p_household_id
      and (e.embedding is null or e.text_hash is distinct from t.text_hash or e.model is distinct from p_model)
      and (e.claimed_at is null or e.claimed_at < v_now - interval '2 minutes')
      and (p_retry or e.attempts < 3 or e.claimed_hash is distinct from t.text_hash)
    order by e.id
    limit least(greatest(coalesce(p_limit, 0), 0), 200)
    for update of e skip locked
  ),
  claimed as (
    update private.search_embeddings e
    set claimed_at = v_now,
        claimed_hash = d.text_hash,
        attempts = case when p_retry or e.claimed_hash is distinct from d.text_hash then 1 else e.attempts + 1 end
    from due d
    where e.id = d.id
    returning e.id, d.text_hash, e.claimed_at, d.content
  )
  select jsonb_agg(jsonb_build_object('id', c.id, 'hash', c.text_hash, 'claimed_at', c.claimed_at, 'text', c.content))
  into v_claimed
  from claimed c;
  return coalesce(v_claimed, '[]'::jsonb);
end
$$;

-- Ends claims: each item has id, hash and claimed_at of its claim and either the vector or an error.
-- Anything that is not exactly a claim of this household is ignored. The number of vectors stored.
create function private.store_search_embeddings(p_household_id uuid, p_model text, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stored integer;
begin
  perform private.check_search_caller(p_household_id, p_model);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200
     or octet_length(p_items::text) > 8000000 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;

  update private.search_embeddings e
  set claimed_at = null, last_error = left(x.error, 60)
  from jsonb_to_recordset(p_items) as x (id uuid, hash text, claimed_at timestamptz, embedding text, error text)
  where e.id = x.id and e.household_id = p_household_id
    and e.claimed_hash = x.hash and e.claimed_at = x.claimed_at
    and x.embedding is null and x.error is not null;

  update private.search_embeddings e
  set embedding = x.embedding::extensions.halfvec(1536), text_hash = x.hash, model = p_model, embedded_at = now(),
      claimed_at = null, attempts = 0, last_error = null
  from jsonb_to_recordset(p_items) as x (id uuid, hash text, claimed_at timestamptz, embedding text, error text)
  where e.id = x.id and e.household_id = p_household_id
    and e.claimed_hash = x.hash and e.claimed_at = x.claimed_at
    and x.embedding is not null;
  get diagnostics v_stored = row_count;
  return v_stored;
end
$$;

-- How much of the household is ready to be searched by meaning (REQ-005).
create function private.search_embeddings_status(p_household_id uuid, p_model text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.check_search_caller(p_household_id, p_model);
  return (
    with entries as (
      select e.last_error, e.claimed_at,
        e.embedding is not null and e.text_hash = t.text_hash and e.model = p_model as current,
        coalesce(e.claimed_at >= clock_timestamp() - interval '2 minutes', false) as running,
        coalesce(e.attempts >= 3 and e.claimed_hash = t.text_hash, false) as failed
      from private.search_texts(p_household_id) t
      left join private.search_embeddings e
        on e.household_id = p_household_id and t.entry_id = coalesce(e.recipe_id, e.restaurant_id, e.activity_id)
    )
    select jsonb_build_object(
      'total', count(*),
      'current', count(*) filter (where current),
      'open', count(*) filter (where not current and not running and not failed),
      'running', count(*) filter (where not current and running),
      'failed', count(*) filter (where not current and not running and failed),
      'lastError', max(last_error) filter (where not current))
    from entries
  );
end
$$;

-- The household's entries by their distance to a question, nearest first. Exact, without an index
-- (decision 4). A stale vector still counts; one of another model never does.
create function private.search_by_meaning(p_household_id uuid, p_model text, p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query extensions.halfvec(1536);
begin
  perform private.check_search_caller(p_household_id, p_model);
  if p_query is null or octet_length(p_query) > 100000 then
    raise exception 'invalid_query' using errcode = '22023';
  end if;
  v_query := p_query::extensions.halfvec(1536);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('kind', n.kind, 'id', n.entry_id, 'similarity', n.similarity)
                              order by n.similarity desc, n.entry_id), '[]'::jsonb)
    from (
      select coalesce(r.kind, case when e.restaurant_id is not null then 'restaurant' else 'activity' end) as kind,
             coalesce(e.recipe_id, e.restaurant_id, e.activity_id) as entry_id,
             round((1 - (e.embedding operator(extensions.<=>) v_query))::numeric, 4) as similarity
      from private.search_embeddings e
      left join public.recipes r on r.household_id = e.household_id and r.id = e.recipe_id
      where e.household_id = p_household_id and e.model = p_model and e.embedding is not null
      order by e.embedding operator(extensions.<=>) v_query
      limit 5000
    ) n
  );
end
$$;

-- The API's side: thin wrappers, run as the caller.

create function public.claim_search_embeddings(p_household_id uuid, p_model text, p_limit integer, p_retry boolean)
returns jsonb language sql set search_path = ''
as $$ select private.claim_search_embeddings($1, $2, $3, $4) $$;

create function public.store_search_embeddings(p_household_id uuid, p_model text, p_items jsonb)
returns integer language sql set search_path = ''
as $$ select private.store_search_embeddings($1, $2, $3) $$;

create function public.search_embeddings_status(p_household_id uuid, p_model text)
returns jsonb language sql stable set search_path = ''
as $$ select private.search_embeddings_status($1, $2) $$;

create function public.search_by_meaning(p_household_id uuid, p_model text, p_query text)
returns jsonb language sql stable set search_path = ''
as $$ select private.search_by_meaning($1, $2, $3) $$;

revoke all on function private.search_texts(uuid) from public, anon, authenticated;
revoke all on function private.check_search_caller(uuid, text) from public, anon, authenticated;
revoke all on function private.claim_search_embeddings(uuid, text, integer, boolean) from public, anon;
revoke all on function private.store_search_embeddings(uuid, text, jsonb) from public, anon;
revoke all on function private.search_embeddings_status(uuid, text) from public, anon;
revoke all on function private.search_by_meaning(uuid, text, text) from public, anon;
revoke all on function public.claim_search_embeddings(uuid, text, integer, boolean) from public, anon;
revoke all on function public.store_search_embeddings(uuid, text, jsonb) from public, anon;
revoke all on function public.search_embeddings_status(uuid, text) from public, anon;
revoke all on function public.search_by_meaning(uuid, text, text) from public, anon;

grant execute on function private.claim_search_embeddings(uuid, text, integer, boolean) to authenticated;
grant execute on function private.store_search_embeddings(uuid, text, jsonb) to authenticated;
grant execute on function private.search_embeddings_status(uuid, text) to authenticated;
grant execute on function private.search_by_meaning(uuid, text, text) to authenticated;
grant execute on function public.claim_search_embeddings(uuid, text, integer, boolean) to authenticated;
grant execute on function public.store_search_embeddings(uuid, text, jsonb) to authenticated;
grant execute on function public.search_embeddings_status(uuid, text) to authenticated;
grant execute on function public.search_by_meaning(uuid, text, text) to authenticated;
