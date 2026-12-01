-- Spec 0069, REQ-004/REQ-010 (AC-035, AC-036): five views of the app. "ai_first" stays "AI First 1";
-- "ai_first_2", "ai_second_1" and "ai_second_2" are new; anything else is refused.
begin;
\ir _helpers.psql
select plan(8);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.view_of(p_member text) returns text language sql stable
security definer set search_path = ''
as $$
  select s.app_view from public.notification_settings s where s.member_id = tests.fx(p_member) limit 1
$$;
grant execute on function tests.view_of(text) to anon, authenticated;

insert into fx (key, id) values ('enrico', tests.create_user('enrico@example.com', 'Enrico'));
insert into fx (key, id) values ('home', tests.create_household('Home', array[tests.fx('enrico')]));

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok($$ select public.set_app_view('ai_first_2') $$, 'AC-035 set_app_view takes "AI First 2"');
select is(tests.view_of('enrico'), 'ai_first_2', 'AC-035 his row says "AI First 2"');
select lives_ok($$ select public.set_app_view('ai_second_1') $$, 'AC-035 set_app_view takes "AI Second 1"');
select lives_ok($$ select public.set_app_view('ai_second_2') $$, 'AC-035 set_app_view takes "AI Second 2"');
select is(tests.view_of('enrico'), 'ai_second_2', 'AC-035 his row says "AI Second 2"');
select lives_ok($$ select public.set_app_view('ai_first') $$, '"ai_first" stays "AI First 1"');
select throws_ok($$ select public.set_app_view('ai_third') $$, '22023', 'invalid_view',
  'AC-036 set_app_view refuses an unknown view');
select tests.clear_authentication();
select throws_ok(
  format($$ update public.notification_settings set app_view = 'ai_third' where member_id = %L $$, tests.fx('enrico')),
  '23514', null, 'AC-036 the check constraint refuses an unknown view');

select * from finish();
rollback;
