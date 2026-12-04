-- contract: KI-Kontingent ohne Aufrufer seit v2026.12.1 (Spec 0075, REQ-019) und Serienregel monthlyWeekday (Spec 0074, Entscheidung 1); min_app_version: 2026.12.1
-- Contract steps after the release v2026.12.1 (04.12.2026), shipped with v2026.12.2.
--
-- * Spec 0075, REQ-019, task 11 — no daily limits: since v2026.12.1 no edge function calls
--   consume_ai_quota (task 10), and no app version ever called it directly (only the functions
--   did, through _shared/quota.ts). The RPC (public wrapper and private body), the counters
--   private.ai_usage, their retention private.purge_ai_usage and its pg_cron job purge-ai-usage
--   go. The counters are only per-person usage numbers; nothing reads them, nothing is restored.
-- * Spec 0074, decision 1, task 10: the released 2026.11.7 does not know the series rule
--   { type: 'monthlyWeekday' } (20261201125750) and skips such series. The minimum version rises to
--   2026.12.1, the published release that knows it (ADR-0015: at most the last published
--   version). Below it the app disables writing and holds the store queue; reading continues.

-- ---------------------------------------------------------------------------------------------
-- AI quota
-- ---------------------------------------------------------------------------------------------

-- By id, so a project whose jobs were removed (reset-app-data) does not stop here.
select cron.unschedule(j.jobid)
from cron.job j
where j.jobname = 'purge-ai-usage';

drop function public.consume_ai_quota(text, integer);
drop function private.consume_ai_quota(text, integer);
drop function private.purge_ai_usage();
drop table private.ai_usage;

-- ---------------------------------------------------------------------------------------------
-- Minimum app version: the last published one (see the header)
-- ---------------------------------------------------------------------------------------------

create or replace function public.min_app_version()
returns text
language sql
stable
set search_path = ''
as $$
  select '2026.12.1'::text
$$;
