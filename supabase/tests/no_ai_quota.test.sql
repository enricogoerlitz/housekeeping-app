-- No daily AI quota (spec 0075, REQ-019, task 11): since v2026.12.1 no edge function counts any
-- more, so the contract migration after that release removes the quota from the database: the
-- RPC consume_ai_quota (public wrapper and private body), the counters private.ai_usage, their
-- retention private.purge_ai_usage and its pg_cron job purge-ai-usage.
begin;
\ir _helpers.psql
select plan(6);

select hasnt_function('public', 'consume_ai_quota', array['text', 'integer'],
  'AC-042: public.consume_ai_quota is gone');
select hasnt_function('private', 'consume_ai_quota', array['text', 'integer'],
  'AC-042: private.consume_ai_quota is gone');
select hasnt_table('private', 'ai_usage', 'AC-042: private.ai_usage is gone');
select hasnt_table('public', 'ai_usage', 'AC-042: there is no public.ai_usage either');
select hasnt_function('private', 'purge_ai_usage', array[]::text[],
  'AC-042: private.purge_ai_usage is gone');
select is((select count(*)::int from cron.job where jobname = 'purge-ai-usage'), 0,
  'AC-042: the pg_cron job purge-ai-usage is gone');

select * from finish();
rollback;
