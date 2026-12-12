-- Merge of feat/sport into develop (11.12.2026): the sport migrations run after
-- 20261211100749_saved_prompt_pins, and sport_goals redefines sync_pull without saved_prompt_pins.
-- Same idempotent patch as in that migration: add the table after saved_prompts in the live definition.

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
