-- 0108_resumen_del_ano.sql
-- El resumen del año: una foto fija por persona y año, un enlace público que
-- solo existe si su dueño lo crea, y la contabilidad de horas de juego por año.
--
-- QUÉ NO CUENTA COMO VISTO ESTE AÑO, que es lo difícil:
--   · Lo marcado en las primeras 24 h de la cuenta cuando es mucho (20 o más
--     entre vistos y altas). Es una mudanza desde otra app, no un año de sofá:
--     medido el 23-dic-2026, las seis cuentas que se mudaron lo hicieron enteras
--     en esa ventana, con hasta 5.514 episodios.
--   · Las tandas: más de 10 del mismo medio con el mismo instante exacto, que es
--     marcar una temporada entera de golpe.
--   · Los días de más de 16 horas de series.
-- Lo primero no se tira: es «lo que trajiste», y tiene su propia tarjeta.
--
-- Los importadores que SÍ traen fecha real (source <> 'app') cuentan en el año
-- de esa fecha: haber visto algo en marzo es de este año aunque la cuenta sea de
-- julio.
--
-- Idempotente y con transacción escrita: `db push` contra producción no la abre.

begin;

-- ── La foto fija ───────────────────────────────────────────────────────────
create table if not exists public.year_recaps (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  year        integer not null check (year between 2026 and 2100),
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  emailed_at  timestamptz,
  -- Nulo = no compartido. Es la única llave de la página pública.
  share_token text unique,
  share_opts  jsonb,
  share_lang  text check (share_lang in ('en', 'es')),
  shared_at   timestamptz,
  primary key (user_id, year)
);

alter table public.year_recaps enable row level security;
revoke all on public.year_recaps from anon, authenticated;
grant select on public.year_recaps to authenticated;
grant all on public.year_recaps to service_role;

drop policy if exists "year_recaps: owner reads own" on public.year_recaps;
create policy "year_recaps: owner reads own"
  on public.year_recaps for select to authenticated
  using (user_id = (select auth.uid()));

-- ── Horas de juego por año ─────────────────────────────────────────────────
-- `library_entries.minutes_played` es un acumulado: dice cuánto llevas, no
-- cuánto este año. Aquí queda, por año, con cuánto empezaba el contador y por
-- dónde va; la resta son las horas de ese año. Lo escribe un disparador, así que
-- no hay que acordarse de sacar una foto cada 31 de diciembre.
create table if not exists public.playtime_years (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  title_id      uuid not null references public.titles(id) on delete cascade,
  year          integer not null,
  start_minutes integer not null,
  end_minutes   integer not null,
  primary key (user_id, title_id, year)
);

alter table public.playtime_years enable row level security;
revoke all on public.playtime_years from anon, authenticated;
grant all on public.playtime_years to service_role;

create or replace function public.playtime_years_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_year integer := extract(year from now() at time zone 'Europe/Madrid');
  -- El primer valor que llega de una fuente es el pasado entero de ese juego,
  -- no horas de este año: el contador empieza ahí.
  v_sigue boolean := tg_op = 'UPDATE'
    and old.minutes_source is not distinct from new.minutes_source;
begin
  insert into public.playtime_years as p (user_id, title_id, year, start_minutes, end_minutes)
  values (new.user_id, new.title_id, v_year,
          case when v_sigue then old.minutes_played else new.minutes_played end,
          new.minutes_played)
  on conflict (user_id, title_id, year) do update
    set end_minutes = excluded.end_minutes,
        start_minutes = case when v_sigue then p.start_minutes else excluded.start_minutes end;
  return null;
end $$;
revoke all on function public.playtime_years_touch() from public, anon, authenticated;

drop trigger if exists playtime_years_insert on public.library_entries;
create trigger playtime_years_insert after insert on public.library_entries
  for each row when (new.minutes_played > 0 and new.minutes_source in ('steam', 'nintendo'))
  execute function public.playtime_years_touch();

drop trigger if exists playtime_years_update on public.library_entries;
create trigger playtime_years_update after update on public.library_entries
  for each row when (new.minutes_played is distinct from old.minutes_played
                     and new.minutes_source in ('steam', 'nintendo'))
  execute function public.playtime_years_touch();

-- ── El cálculo ─────────────────────────────────────────────────────────────
-- Solo hechos: números, títulos y carátulas. Qué tarjetas salen y con qué
-- palabras lo decide el cliente (app/src/domain/yearRecap.ts).
create or replace function public.compute_year_recap(p_user uuid, p_year integer)
returns jsonb language sql stable security definer set search_path = '' as $$
with lim as (
  select pr.created_at as alta,
         make_timestamptz(p_year, 1, 1, 0, 0, 0, 'Europe/Madrid') as desde,
         make_timestamptz(p_year + 1, 1, 1, 0, 0, 0, 'Europe/Madrid') as hasta,
         (select count(*) from public.watch_events w
           where w.user_id = p_user and w.source = 'app'
             and w.watched_at >= pr.created_at and w.watched_at < pr.created_at + interval '24 hours')
         + (select count(*) from public.library_entries l
             where l.user_id = p_user
               and l.added_at >= pr.created_at and l.added_at < pr.created_at + interval '24 hours')
         >= 20 as mudanza
  from public.profiles pr where pr.id = p_user
),
ev as (
  select t.id as tid, t.kind, e.season_number as s, w.source,
         (w.watched_at at time zone 'Europe/Madrid') as lt,
         coalesce(e.runtime, t.episode_run_time, case when t.kind = 'tv' then 40 end, 0) as mins,
         count(*) over (partition by w.watched_at, t.kind) as lote
  from lim
  join public.watch_events w on w.user_id = p_user and w.watched_at >= lim.desde and w.watched_at < lim.hasta
  join public.episodes e on e.id = w.episode_id and e.season_number > 0
  join public.titles t on t.id = e.title_id
  where not (lim.mudanza and w.source = 'app'
             and w.watched_at >= lim.alta and w.watched_at < lim.alta + interval '24 hours')
),
dia as (
  select *, sum(mins) filter (where kind = 'tv') over (partition by lt::date) as mins_dia
  from ev where lote <= 10
),
ok as materialized (
  select * from dia where kind <> 'tv' or coalesce(mins_dia, 0) <= 960
),
nota as (
  select r.title_id, r.score from public.ratings r where r.user_id = p_user and r.title_id is not null
),
ficha as (
  select t.id, jsonb_build_object('kind', t.kind, 'name', t.name, 'nameEs', t.name_es, 'poster', t.poster_path) as j
  from public.titles t
  where t.id in (select tid from ok)
     or t.id in (select title_id from public.library_entries where user_id = p_user)
     or t.id in (select title_id from nota)
),
series as (
  select tid, count(*) as eps, sum(mins) as mins, count(distinct s) as temporadas
  from ok where kind = 'tv' group by tid
),
-- Con menos de diez episodios un género no dice nada de nadie: sale vacío, y sin
-- géneros el cliente no reparte personaje.
generos as (
  select g, count(*) as n
  from ok join public.titles t on t.id = ok.tid, unnest(t.genres) g
  where ok.kind = 'tv' and (select count(*) from ok where kind = 'tv') >= 10 group by g
),
-- Notas puestas de una en una: un día con 20 o más es una importación.
notas_anio as (
  select r.title_id, r.score, r.created_at,
         count(*) over (partition by (r.created_at at time zone 'Europe/Madrid')::date) as del_dia
  from public.ratings r, lim
  where r.user_id = p_user and r.created_at >= lim.desde and r.created_at < lim.hasta
),
contra as (
  select n.title_id, n.score, round(t.vote_average, 1) as media, n.score - t.vote_average as dif
  from notas_anio n join public.titles t on t.id = n.title_id
  where n.del_dia < 20 and t.vote_average > 0 and abs(n.score - t.vote_average) >= 1
),
amigos as (
  select p.id from public.profiles p
  where not p.is_private and public.is_friend(p_user, p.id)
),
comunes as (
  select s.tid, s.mins,
         (select count(distinct w.user_id) from public.watch_events w
           join public.episodes e on e.id = w.episode_id
           where e.title_id = s.tid and e.season_number > 0
             and w.user_id in (select id from amigos)) as n
  from series s
),
-- ── Lo que trajiste ──
tandas as (
  select (l.added_at at time zone 'Europe/Madrid')::date as d
  from public.library_entries l where l.user_id = p_user group by 1 having count(*) >= 20
),
traido as materialized (
  select l.title_id as tid, t.kind, t.genres
  from lim
  join public.library_entries l on l.user_id = p_user
  join public.titles t on t.id = l.title_id
  where (lim.alta >= lim.desde and lim.alta < lim.hasta and (
           -- Una fecha anterior a la cuenta solo la escribe un importador.
           l.added_at < lim.alta
           or (lim.mudanza and l.added_at < lim.alta + interval '24 hours')
           or exists (select 1 from public.watch_events w join public.episodes e on e.id = w.episode_id
                       where w.user_id = p_user and e.title_id = l.title_id and w.source <> 'app')))
     or (l.added_at >= greatest(lim.alta, lim.desde) and l.added_at < lim.hasta
         and (l.added_at at time zone 'Europe/Madrid')::date in (select d from tandas))
),
traido_generos as (
  select kind, g, n, row_number() over (partition by kind order by n desc, g) as pos
  from (select kind, g, count(*) as n from traido, unnest(genres) g group by kind, g) x
),
traido_caras as (
  select tr.tid, tr.kind, n.score,
         row_number() over (partition by tr.kind order by n.score desc nulls last, t.vote_average desc nulls last, t.id) as pos
  from traido tr join public.titles t on t.id = tr.tid left join nota n on n.title_id = tr.tid
  where t.poster_path is not null
)
select jsonb_build_object(
  'year', p_year,
  'totals', (select jsonb_build_object(
      'tvMinutes', coalesce(sum(mins) filter (where kind = 'tv'), 0),
      'movieMinutes', coalesce(sum(mins) filter (where kind = 'movie'), 0),
      'episodes', count(*) filter (where kind = 'tv'),
      'shows', count(distinct tid) filter (where kind = 'tv'),
      'movies', count(*) filter (where kind = 'movie'),
      'games', count(*) filter (where kind = 'game')) from ok),
  -- Un color por día; si coinciden, gana lo menos frecuente.
  'days', coalesce((select jsonb_object_agg(d, k) from (
      select to_char(lt, 'MM-DD') as d,
             case when bool_or(kind = 'game') then 'game' when bool_or(kind = 'movie') then 'movie' else 'tv' end as k
      from ok group by 1) x), '{}'),
  'months', (select jsonb_agg((select count(*) from ok where kind = 'tv' and extract(month from lt) = m) order by m)
             from generate_series(1, 12) m),
  'weekdays', (select jsonb_agg((select count(*) from ok where kind = 'tv' and extract(isodow from lt) = d) order by d)
               from generate_series(1, 7) d),
  -- La hora solo se sabe de lo marcado en la app: los importadores traen el día.
  'hours', (select jsonb_agg((select count(*) from ok where source = 'app' and extract(hour from lt) = h) order by h)
            from generate_series(0, 23) h),
  'shows', coalesce((select jsonb_agg(f.j || jsonb_build_object('episodes', s.eps, 'minutes', s.mins, 'seasons', s.temporadas)
                       order by s.mins desc, s.eps desc)
      from (select * from series order by mins desc, eps desc limit 5) s join ficha f on f.id = s.tid), '[]'),
  'movies', coalesce((select jsonb_agg(f.j || jsonb_build_object('minutes', m.mins, 'date', to_char(m.lt, 'YYYY-MM-DD'), 'score', m.score)
                       order by m.score desc nulls last, m.lt)
      from (select ok.*, n.score from ok left join nota n on n.title_id = ok.tid
             where ok.kind = 'movie' order by n.score desc nulls last, ok.lt limit 3) m join ficha f on f.id = m.tid), '[]'),
  'games', coalesce((select jsonb_agg(f.j || jsonb_build_object('date', to_char(g.lt, 'YYYY-MM-DD'), 'score', g.score)
                       order by g.score desc nulls last, g.lt)
      from (select ok.*, n.score from ok left join nota n on n.title_id = ok.tid
             where ok.kind = 'game' order by n.score desc nulls last, ok.lt limit 4) g join ficha f on f.id = g.tid), '[]'),
  'mostPlayed', (select f.j || jsonb_build_object('minutes', l.minutes_played)
      from public.library_entries l join public.titles t on t.id = l.title_id and t.kind = 'game'
      join ficha f on f.id = l.title_id
      where l.user_id = p_user and l.minutes_played >= 600 order by l.minutes_played desc limit 1),
  'genres', coalesce((select jsonb_agg(jsonb_build_object('name', g.g, 'episodes', g.n,
                        'share', round(g.n::numeric / nullif((select count(*) from ok where kind = 'tv'), 0), 3),
                        'shows', (select jsonb_agg(x.j order by x.mins desc) from (
                            select f.j, s.mins from series s join public.titles t on t.id = s.tid
                            join ficha f on f.id = s.tid
                            where g.g = any (t.genres) order by s.mins desc limit 2) x)) order by g.n desc, g.g)
      from (select * from generos order by n desc, g limit 8) g), '[]'),
  'ratings', (select count(*) from notas_anio),
  'versus', jsonb_build_object(
      'above', (select f.j || jsonb_build_object('score', c.score, 'average', c.media)
                from contra c join ficha f on f.id = c.title_id where c.dif > 0 order by c.dif desc, f.id limit 1),
      'below', (select f.j || jsonb_build_object('score', c.score, 'average', c.media)
                from contra c join ficha f on f.id = c.title_id where c.dif < 0 order by c.dif, f.id limit 1)),
  'imported', jsonb_build_object(
      'shows', (select count(*) from traido where kind = 'tv'),
      'movies', (select count(*) from traido where kind = 'movie'),
      'games', (select count(*) from traido where kind = 'game'),
      'since', (select extract(year from min(w.watched_at) at time zone 'Europe/Madrid')
                from public.watch_events w join public.episodes e on e.id = w.episode_id
                where w.user_id = p_user and w.source <> 'app' and e.title_id in (select tid from traido)),
      'genres', (select jsonb_build_object(
          'tv', coalesce(jsonb_agg(g order by pos) filter (where kind = 'tv'), '[]'),
          'movie', coalesce(jsonb_agg(g order by pos) filter (where kind = 'movie'), '[]'),
          'game', coalesce(jsonb_agg(g order by pos) filter (where kind = 'game'), '[]')) from traido_generos where pos <= 3),
      'covers', coalesce((select jsonb_agg(f.j order by c.pos, c.kind) from traido_caras c join ficha f on f.id = c.tid
                          where c.pos <= 4), '[]')),
  -- Privado siempre: rpc_shared_recap no lo copia bajo ninguna opción.
  'friends', jsonb_build_object(
      'count', (select count(*) from amigos),
      'onlyYou', coalesce((select jsonb_agg(f.j order by c.mins desc) from comunes c join ficha f on f.id = c.tid where c.n = 0), '[]'),
      'together', coalesce((select jsonb_agg(x.j order by x.n desc, x.mins desc) from (
          select f.j || jsonb_build_object('friends', c.n) as j, c.n, c.mins
          from comunes c join ficha f on f.id = c.tid where c.n >= 2 order by c.n desc, c.mins desc limit 3) x), '[]'))
) from lim
$$;
revoke all on function public.compute_year_recap(uuid, integer) from public, anon, authenticated;
grant execute on function public.compute_year_recap(uuid, integer) to service_role;

-- ── Compartir ──────────────────────────────────────────────────────────────
-- Crea el enlace o cambia lo que enseña; la dirección no cambia al retocarlo.
create or replace function public.rpc_share_recap(p_year integer, p_opts jsonb, p_lang text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  update public.year_recaps r set
    share_token = coalesce(r.share_token, translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_')),
    share_opts = jsonb_build_object(
      'titles',   coalesce((p_opts ->> 'titles')::boolean, false),
      'amounts',  coalesce((p_opts ->> 'amounts')::boolean, false),
      'ratings',  coalesce((p_opts ->> 'ratings')::boolean, false),
      'days',     coalesce((p_opts ->> 'days')::boolean, false),
      'schedule', coalesce((p_opts ->> 'schedule')::boolean, false)),
    share_lang = case when p_lang = 'es' then 'es' else 'en' end,
    shared_at = now()
  where r.user_id = (select auth.uid()) and r.year = p_year
  returning r.share_token into v_token;
  if v_token is null then raise exception 'no recap for %', p_year using errcode = 'P0002'; end if;
  return v_token;
end $$;
revoke all on function public.rpc_share_recap(integer, jsonb, text) from public, anon;
grant execute on function public.rpc_share_recap(integer, jsonb, text) to authenticated;

create or replace function public.rpc_unshare_recap(p_year integer)
returns void language sql security definer set search_path = '' as $$
  update public.year_recaps set share_token = null, share_opts = null, share_lang = null, shared_at = null
  where user_id = (select auth.uid()) and year = p_year
$$;
revoke all on function public.rpc_unshare_recap(integer) from public, anon;
grant execute on function public.rpc_unshare_recap(integer) to authenticated;

-- Lo que ve quien abre el enlace. Solo la llama la edge function con la clave de
-- servicio: a `anon` no se le abre nada en la base. Es una lista de lo que SÍ
-- sale, no de lo que se quita — un campo nuevo en la foto nace privado.
create or replace function public.rpc_shared_recap(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', p.display_name, 'handle', p.handle, 'lang', r.share_lang, 'year', r.year,
    'opts', o,
    'totals', case when (o ->> 'amounts')::boolean then d -> 'totals' end,
    'days', case when (o ->> 'days')::boolean then d -> 'days' end,
    'weekdays', case when (o ->> 'schedule')::boolean then d -> 'weekdays' end,
    'hours', case when (o ->> 'schedule')::boolean then d -> 'hours' end,
    'shows', case when (o ->> 'titles')::boolean then
      (select jsonb_agg(case when (o ->> 'amounts')::boolean then x else x - 'episodes' - 'minutes' - 'seasons' end order by i)
       from jsonb_array_elements(d -> 'shows') with ordinality e(x, i)) end,
    'movies', case when (o ->> 'titles')::boolean then
      (select jsonb_agg(x - 'minutes' - case when (o ->> 'ratings')::boolean then '' else 'score' end
                          - case when (o ->> 'days')::boolean then '' else 'date' end order by i)
       from jsonb_array_elements(d -> 'movies') with ordinality e(x, i)) end,
    'games', case when (o ->> 'titles')::boolean then
      (select jsonb_agg(x - case when (o ->> 'ratings')::boolean then '' else 'score' end
                          - case when (o ->> 'days')::boolean then '' else 'date' end order by i)
       from jsonb_array_elements(d -> 'games') with ordinality e(x, i)) end,
    -- Vacío no es ausente: sin géneros el personaje sale de las películas.
    'genres', case when (o ->> 'titles')::boolean then
      coalesce((select jsonb_agg(case when (o ->> 'amounts')::boolean then x else x - 'episodes' end order by i)
       from jsonb_array_elements(d -> 'genres') with ordinality e(x, i)), '[]') end,
    'versus', case when (o ->> 'titles')::boolean and (o ->> 'ratings')::boolean then d -> 'versus' end,
    'imported', case when (o ->> 'titles')::boolean then d -> 'imported' end
  ))
  from public.year_recaps r
  join public.profiles p on p.id = r.user_id,
  lateral (select r.data as d, r.share_opts as o) v
  where r.share_token = p_token
$$;
revoke all on function public.rpc_shared_recap(text) from public, anon, authenticated;
grant execute on function public.rpc_shared_recap(text) to service_role;

-- ── La imagen del enlace ───────────────────────────────────────────────────
-- La pinta el navegador del dueño y se guarda como <token>.png. El cubo es
-- PRIVADO: la sirve la edge function mirando antes si el enlace sigue vivo, así
-- que desactivarlo apaga también la imagen.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recaps', 'recaps', false, 2097152, array['image/png'])
on conflict (id) do nothing;

drop policy if exists "recaps: owner all" on storage.objects;
create policy "recaps: owner all"
  on storage.objects for all to authenticated
  using (bucket_id = 'recaps' and exists (
    select 1 from public.year_recaps r
    where r.user_id = (select auth.uid()) and r.share_token || '.png' = name))
  with check (bucket_id = 'recaps' and exists (
    select 1 from public.year_recaps r
    where r.user_id = (select auth.uid()) and r.share_token || '.png' = name));

commit;
