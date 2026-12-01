-- Spec 0074, REQ-001: a series may repeat on the n-th weekday of the month ("jeden ersten
-- Freitag", "am letzten Dienstag"): {"type": "monthlyWeekday", "ordinal": 1–4 | -1, "weekday": 1–7}.
-- Additive (rule 30-database):
--
-- * private.is_series_rule accepts the new shape, strictly (exact keys, numbers, ranges); the other
--   shapes are unchanged from 20261126111313. Existing rows stay valid.
-- * recurring_items_rule_valid keeps the rhythms of a Dauerposten: no yearly, no monthlyWeekday
--   (decision 1). private.recurring_item_due therefore never sees the new shape.
-- * The released 2026.11.7 skips a series whose rule it cannot read (mapping toActivitySeries,
--   SeriesRuleSchema.safeParse): it shows no such series and never writes one. min_app_version is
--   raised by a contract migration in the release after this one (ADR-0015: never above the last
--   published version).

-- First the Dauerposten constraint, then the wider rule: no moment accepts the new shape there
-- (security check 01.12.).
alter table public.recurring_items
  drop constraint recurring_items_rule_valid,
  add constraint recurring_items_rule_valid
    check (private.is_series_rule(rule) and rule ->> 'type' not in ('yearly', 'monthlyWeekday'));

create or replace function private.is_series_rule(p_rule jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_keys text[];
begin
  if jsonb_typeof(p_rule) is distinct from 'object' then
    return false;
  end if;
  select array_agg(k order by k) into v_keys from jsonb_object_keys(p_rule) k;
  case p_rule ->> 'type'
    when 'weekly' then
      return v_keys = array['every', 'type', 'weekdays']
        and jsonb_typeof(p_rule -> 'every') = 'number' and (p_rule ->> 'every') ~ '^[0-9]{1,2}$'
        and (p_rule ->> 'every')::integer between 1 and 52
        and jsonb_typeof(p_rule -> 'weekdays') = 'array'
        and jsonb_array_length(p_rule -> 'weekdays') between 1 and 7
        and not exists (select 1 from jsonb_array_elements(p_rule -> 'weekdays') w
                        where jsonb_typeof(w) <> 'number' or w::text !~ '^[1-7]$')
        and (select count(distinct w::text) from jsonb_array_elements(p_rule -> 'weekdays') w)
            = jsonb_array_length(p_rule -> 'weekdays');
    when 'monthly' then
      return v_keys = array['day', 'type']
        and jsonb_typeof(p_rule -> 'day') = 'number' and (p_rule ->> 'day') ~ '^[0-9]{1,2}$'
        and (p_rule ->> 'day')::integer between 1 and 31;
    when 'monthlyWeekday' then
      return v_keys = array['ordinal', 'type', 'weekday']
        and jsonb_typeof(p_rule -> 'ordinal') = 'number' and (p_rule ->> 'ordinal') ~ '^(-1|[1-4])$'
        and jsonb_typeof(p_rule -> 'weekday') = 'number' and (p_rule ->> 'weekday') ~ '^[1-7]$';
    when 'yearly' then
      return v_keys = array['type'];
    else
      return false;
  end case;
end
$$;
