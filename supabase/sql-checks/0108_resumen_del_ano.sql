-- Matriz de 0108 y 0109: el resumen del año. Lo que se comprueba es lo que haría daño:
-- que una mudanza no se cuente como un año de sofá, que nadie lea el resumen de
-- otro, y que el enlace público enseñe solo lo que su dueño eligió.
--
--   supabase/sql-checks/correr.sh         # todas
--
-- Todo dentro de una transacción que acaba en `rollback`. Los tmdb_id son
-- 7108xx, marcados a propósito: un número alto NO es un rango seguro.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('01080001-0108-0000-0000-000000000001', 'mudanza-0108@example.com'),
  ('01080002-0108-0000-0000-000000000002', 'amiga-0108@example.com'),
  ('01080003-0108-0000-0000-000000000003', 'privado-0108@example.com');
update public.profiles set created_at = '2026-07-14 10:00+02', invited_at = now(),
  handle = 'recap0108' || right(id::text, 1), is_private = right(id::text, 1) = '3'
where id::text like '0108000_-0108-%';
insert into public.friendships (a, b, requested_by, status) values
  ('01080001-0108-0000-0000-000000000001', '01080002-0108-0000-0000-000000000002', '01080001-0108-0000-0000-000000000001', 'accepted'),
  ('01080001-0108-0000-0000-000000000001', '01080003-0108-0000-0000-000000000003', '01080001-0108-0000-0000-000000000001', 'accepted');

insert into public.titles (tmdb_id, kind, name, genres, vote_average, poster_path) values
  (710801, 'tv', '0108 mudada', '{Drama}', 8, '/a.jpg'),
  (710802, 'tv', '0108 vista', '{Talk,Comedy}', 7, '/b.jpg'),
  (710803, 'movie', '0108 peli', '{Drama}', 7.5, '/c.jpg'),
  (710804, 'game', '0108 juego', '{Shooter}', 6, 'hash');
insert into public.episodes (title_id, season_number, episode_number, runtime)
select t.id, 1, n, 30 from public.titles t, generate_series(1, 40) n where t.tmdb_id in (710801, 710802)
union all select t.id, 1, 1, 100 from public.titles t where t.tmdb_id in (710803, 710804)
-- El cine y los juegos ya nacen con su episodio sintético.
on conflict (title_id, season_number, episode_number) do update set runtime = excluded.runtime;

create function pg_temp.ve(quien int, serie int, desde int, hasta int, cuando timestamptz, paso interval, fuente text)
returns void language sql as $$
  insert into public.watch_events (user_id, episode_id, watched_at, source)
  select format('0108000%s-0108-0000-0000-00000000000%s', quien, quien)::uuid, e.id, cuando + paso * (e.episode_number - desde), fuente
  from public.episodes e join public.titles t on t.id = e.title_id
  where t.tmdb_id = serie and e.episode_number between desde and hasta
$$;
insert into public.library_entries (user_id, title_id, added_at)
select '01080001-0108-0000-0000-000000000001', id,
       case tmdb_id when 710801 then '2026-07-14 11:00+02'::timestamptz else '2026-09-01 12:00+02' end
from public.titles where tmdb_id between 710801 and 710804;

-- La mudanza: 30 episodios, uno por minuto, en la primera hora de la cuenta.
select pg_temp.ve(1, 710801, 1, 30, '2026-07-14 11:00+02', '1 minute', 'app');
-- Con fecha real de un importador y anterior a la cuenta: es de este año.
select pg_temp.ve(1, 710802, 1, 2, '2026-03-05 22:00+01', '1 day', 'tvtime_import');
-- Vistos de verdad, en la app.
select pg_temp.ve(1, 710802, 3, 5, '2026-09-10 22:00+02', '7 days', 'app');
-- Una tanda con fecha anterior a la cuenta: 12 con el mismo instante. Fuera.
select pg_temp.ve(1, 710802, 20, 31, '2026-04-01 20:00+02', '0', 'tvtime_import');
select pg_temp.ve(1, 710803, 1, 1, '2026-09-12 21:00+02', '0', 'app');
-- El primer minuto de 2027 en Madrid es otro año.
select pg_temp.ve(1, 710802, 6, 6, '2027-01-01 00:01+01', '0', 'app');
insert into public.ratings (user_id, title_id, score, created_at)
select '01080001-0108-0000-0000-000000000001', id, 4, '2026-09-13' from public.titles where tmdb_id = 710803;
-- Los dos amigos han visto la serie; el privado no cuenta.
select pg_temp.ve(2, 710803, 1, 1, '2026-09-12', '0', 'app');
select pg_temp.ve(3, 710802, 3, 3, '2026-09-12', '0', 'app');

create temp table r as select public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026) as d;

do $$ declare d jsonb; begin
  select r.d into d from r;
  assert (d #>> '{totals,episodes}')::int = 5, 'episodios: ' || (d ->> 'totals');
  assert (d #>> '{totals,tvMinutes}')::int = 150, 'minutos de serie: ' || (d ->> 'totals');
  assert (d #>> '{totals,movies}')::int = 1, 'películas: ' || (d ->> 'totals');
  assert d -> 'days' ->> '07-14' is null, 'el día de la mudanza no puede estar encendido';
  assert d -> 'days' ->> '09-12' = 'movie' and d -> 'days' ->> '03-05' = 'tv', 'días: ' || (d ->> 'days');
  assert (d #>> '{hours,22}')::int = 3, 'la hora solo cuenta lo de la app: ' || (d ->> 'hours');
  -- Traído: la serie de la mudanza y la que vino por el importador. Lo añadido
  -- en septiembre, de uno en uno, no.
  assert (d #>> '{imported,shows}')::int = 2 and (d #>> '{imported,movies}')::int = 0, 'traído: ' || (d ->> 'imported');
  assert (d #>> '{imported,since}')::int = 2026, 'desde: ' || (d ->> 'imported');
  assert d -> 'genres' = '[]', 'con cinco episodios no hay géneros: ' || (d ->> 'genres');
  assert d #>> '{versus,below,name}' = '0108 peli' and d #> '{versus,above}' = 'null', 'contra: ' || (d ->> 'versus');
  assert (d #>> '{friends,count}')::int = 1, 'el perfil privado no cuenta: ' || (d ->> 'friends');
  assert d #>> '{friends,onlyYou,0,name}' = '0108 vista', 'solo tú: ' || (d ->> 'friends');
end $$;

-- Pocas cosas el primer día no son una mudanza: son un primer día.
delete from public.watch_events w using public.episodes e, public.titles t
where w.episode_id = e.id and e.title_id = t.id and t.tmdb_id = 710801 and e.episode_number > 5
  and w.user_id = '01080001-0108-0000-0000-000000000001';
update r set d = public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026);
do $$ declare d jsonb; begin
  select r.d into d from r;
  assert (d #>> '{totals,episodes}')::int = 10, 'cinco episodios el primer día sí cuentan';
  assert (d #>> '{genres,0,share}')::numeric = 0.5 and d #>> '{genres,0,shows,0,name}' is not null, 'géneros: ' || (d ->> 'genres');
end $$;

-- Quien trae su historial al tercer día también está importando.
savepoint tercer_dia;
select pg_temp.ve(1, 710801, 6, 40, '2026-07-16 20:00+02', '0', 'app');
do $$ declare d jsonb; begin
  d := public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026);
  assert (d #>> '{totals,episodes}')::int = 10, 'importar al tercer día no es verlo: ' || (d ->> 'totals');
end $$;
rollback to tercer_dia;

-- Pasada la primera semana, marcar de golpe es ponerse al día y cuenta (0109): 11 con
-- el mismo instante, y 35 seguidos que suman más de 16 horas.
savepoint golpe;
select pg_temp.ve(1, 710802, 10, 19, '2026-10-01 20:00+02', '0', 'app');
select pg_temp.ve(1, 710802, 32, 32, '2026-10-01 20:00+02', '0', 'app');
select pg_temp.ve(1, 710801, 6, 40, '2026-12-18 00:17+01', '3 seconds', 'app');
do $$ declare d jsonb; begin
  d := public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026);
  assert (d #>> '{totals,episodes}')::int = 56, 'lo marcado de golpe meses después cuenta: ' || (d ->> 'totals');
  assert (d #>> '{totals,tvMinutes}')::int = 1680, 'y sus minutos: ' || (d ->> 'totals');
  assert d -> 'days' ->> '12-18' = 'tv' and d -> 'days' ->> '10-01' = 'tv', 'y su día: ' || (d ->> 'days');
  assert (d #>> '{months,11}')::int = 35, 'y su mes: ' || (d ->> 'months');
  assert (d #>> '{hours,0}')::int = 0 and (d #>> '{hours,20}')::int = 0, 'pero no la hora: ' || (d ->> 'hours');
  assert (select sum(x::int) from jsonb_array_elements_text(d -> 'weekdays') x) = 10, 'ni el día de la semana: ' || (d ->> 'weekdays');
end $$;
rollback to golpe;

-- Lo que trajiste es la primera tanda de cada medio; la segunda ya es uso normal.
savepoint tandas;
insert into public.titles (tmdb_id, kind, name) select 710810 + n, 'movie', '0109 cine ' || n from generate_series(1, 45) n;
insert into public.library_entries (user_id, title_id, added_at)
select '01080001-0108-0000-0000-000000000001', id,
       case when tmdb_id <= 710830 then '2026-08-25 12:00+02'::timestamptz else '2026-09-28 12:00+02' end
from public.titles where tmdb_id between 710811 and 710855;
-- Lo que entró ese mismo día viene en la misma tanda, sea del medio que sea.
update public.library_entries set added_at = '2026-08-25 12:00+02'
where user_id = '01080001-0108-0000-0000-000000000001' and title_id = (select id from public.titles where tmdb_id = 710804);
do $$ declare d jsonb; begin
  d := public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026);
  assert (d #>> '{imported,movies}')::int = 20, 'solo la primera tanda de cine: ' || (d ->> 'imported');
  assert (d #>> '{imported,games}')::int = 1, 'y lo que vino con ella: ' || (d ->> 'imported');
end $$;
rollback to tandas;

-- ── Quién lo lee y qué enseña el enlace ───────────────────────────────────
insert into public.year_recaps (user_id, year, data) select '01080001-0108-0000-0000-000000000001', 2026, d from r;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"01080002-0108-0000-0000-000000000002","role":"authenticated"}', true);
do $$ begin
  assert (select count(*) from public.year_recaps) = 0, 'una amiga no lee el resumen de otro';
  begin perform public.rpc_share_recap(2026, '{}', 'es'); assert false, 'compartió sin tener resumen';
  exception when no_data_found then null; end;
  begin perform public.rpc_shared_recap('x'); assert false, 'rpc_shared_recap abierta a la sesión';
  exception when insufficient_privilege then null; end;
  begin perform public.compute_year_recap('01080001-0108-0000-0000-000000000001', 2026); assert false, 'compute abierta a la sesión';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub":"01080001-0108-0000-0000-000000000001","role":"authenticated"}', true);
create temp table tk as select public.rpc_share_recap(2026, '{"titles":true,"days":false}', 'es') as t;
do $$ begin
  assert (select t from tk) ~ '^[A-Za-z0-9_-]{16}$', 'el token';
  assert public.rpc_share_recap(2026, '{"titles":true,"amounts":false}', 'es') = (select t from tk), 'retocar no cambia la dirección';
  begin update public.year_recaps set data = '{}'; assert false, 'el dueño no edita sus cifras';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$ declare d jsonb; begin
  d := public.rpc_shared_recap((select t from tk));
  assert d ? 'shows' and d ->> 'lang' = 'es', 'títulos sí: ' || d::text;
  assert not d ?| array['totals', 'days', 'weekdays', 'hours', 'versus', 'friends', 'ratings', 'months'], 'se escapa algo: ' || d::text;
  assert not (d #> '{shows,0}') ?| array['minutes', 'episodes'], 'cantidades en series: ' || (d ->> 'shows');
  assert not (d #> '{movies,0}') ?| array['score', 'date', 'minutes'], 'nota o fecha en cine: ' || (d ->> 'movies');
  assert not (d #> '{genres,0}') ? 'episodes', 'cantidades en géneros';
  update public.year_recaps set share_opts = '{"titles":true,"amounts":true,"ratings":true,"days":true,"schedule":true}'
    where user_id = '01080001-0108-0000-0000-000000000001';
  d := public.rpc_shared_recap((select t from tk));
  assert d ?& array['totals', 'days', 'weekdays', 'versus'] and (d #> '{movies,0}') ?& array['score', 'date'], 'con todo encendido: ' || d::text;
  assert not d ? 'friends', 'los amigos no salen NUNCA';
end $$;

set local role authenticated;
select public.rpc_unshare_recap(2026);
reset role;
do $$ begin assert public.rpc_shared_recap((select t from tk)) is null, 'el enlace desactivado sigue vivo'; end $$;

-- ── Horas de juego por año ────────────────────────────────────────────────
update public.library_entries set minutes_played = 6000, minutes_source = 'steam'
where user_id = '01080001-0108-0000-0000-000000000001' and title_id = (select id from public.titles where tmdb_id = 710804);
update public.library_entries set minutes_played = 6090
where user_id = '01080001-0108-0000-0000-000000000001' and title_id = (select id from public.titles where tmdb_id = 710804);
do $$ declare p record; begin
  select * into strict p from public.playtime_years where user_id = '01080001-0108-0000-0000-000000000001';
  assert p.start_minutes = 6000 and p.end_minutes = 6090, format('el pasado no son horas de este año: %s → %s', p.start_minutes, p.end_minutes);
end $$;
-- Un juego importado sin estrenar: sus primeras horas sí son de este año.
delete from public.playtime_years where user_id = '01080001-0108-0000-0000-000000000001';
update public.library_entries set minutes_played = 0
where user_id = '01080001-0108-0000-0000-000000000001' and title_id = (select id from public.titles where tmdb_id = 710804);
delete from public.playtime_years where user_id = '01080001-0108-0000-0000-000000000001';
update public.library_entries set minutes_played = 1200
where user_id = '01080001-0108-0000-0000-000000000001' and title_id = (select id from public.titles where tmdb_id = 710804);
do $$ declare p record; begin
  select * into strict p from public.playtime_years where user_id = '01080001-0108-0000-0000-000000000001';
  assert p.start_minutes = 0 and p.end_minutes = 1200, format('el estreno no cuenta: %s → %s', p.start_minutes, p.end_minutes);
end $$;

rollback;
\echo '0108: ok'
