-- 0109_importacion_solo_al_principio.sql
-- El resumen del año: importar es cosa de los primeros días (Carlos, 23-dic-2026:
-- «si luego al cabo de los meses mete varios de golpe ya no es importación»).
--
-- 0108 tiraba en CUALQUIER fecha las tandas de más de 10 con el mismo instante y
-- los días de más de 16 horas de series. Quien se pone al día de una sentada
-- perdía esas series enteras: 28 episodios marcados en minuto y medio, cinco
-- meses después de abrir la cuenta, dejaron un año sin sus 23 horas.
--
-- Ahora esos dos filtros solo valen la primera semana de la cuenta, por quien trae
-- su historial al segundo día, y para las fechas anteriores a ella, que solo
-- escribe un importador. Después todo cuenta, con una salvedad: lo marcado de golpe no entra en el día de la semana ni en la hora,
-- porque son los de marcarlo y no los de verlo.
--
-- Y «lo que trajiste» es la primera tanda de cada medio, no cualquiera.
--
-- Solo cambia `compute_year_recap`. Las fotos ya guardadas se rehacen con
-- `"refresh": true` (docs/DEPLOY.md).

begin;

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
         w.watched_at >= lim.alta + interval '7 days' as asentado,
         count(*) over (partition by w.watched_at, t.kind) as lote
  from lim
  join public.watch_events w on w.user_id = p_user and w.watched_at >= lim.desde and w.watched_at < lim.hasta
  join public.episodes e on e.id = w.episode_id and e.season_number > 0
  join public.titles t on t.id = e.title_id
  where not (lim.mudanza and w.source = 'app'
             and w.watched_at >= lim.alta and w.watched_at < lim.alta + interval '24 hours')
),
dia as (
  select *, lote > 10 or (kind = 'tv' and
         coalesce(sum(mins) filter (where kind = 'tv' and lote <= 10) over (partition by lt::date), 0) > 960) as golpe
  from ev
),
ok as materialized (
  select * from dia where asentado or not golpe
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
-- Notas puestas de una en una: 20 o más en un día, al llegar, es una importación.
notas_anio as (
  select r.title_id, r.score, r.created_at, r.created_at >= lim.alta + interval '7 days' as asentada,
         count(*) over (partition by (r.created_at at time zone 'Europe/Madrid')::date) as del_dia
  from public.ratings r, lim
  where r.user_id = p_user and r.created_at >= lim.desde and r.created_at < lim.hasta
),
contra as (
  select n.title_id, n.score, round(t.vote_average, 1) as media, n.score - t.vote_average as dif
  from notas_anio n join public.titles t on t.id = n.title_id
  where (n.asentada or n.del_dia < 20) and t.vote_average > 0 and abs(n.score - t.vote_average) >= 1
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
-- La primera tanda de cada medio: quien llegó por las series y estrena los juegos
-- a los dos meses también los trae. La segunda ya es uso normal.
tandas as (
  select distinct on (t.kind) t.kind, (l.added_at at time zone 'Europe/Madrid')::date as d
  from lim
  join public.library_entries l on l.user_id = p_user and l.added_at >= lim.alta
  join public.titles t on t.id = l.title_id
  group by 1, 2 having count(*) >= 20 order by 1, 2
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
  'weekdays', (select jsonb_agg((select count(*) from ok where kind = 'tv' and not golpe and extract(isodow from lt) = d) order by d)
               from generate_series(1, 7) d),
  -- El ritmo no mira lo marcado de golpe: ese día y esa hora son los de marcarlo.
  -- La hora solo se sabe de lo marcado en la app: los importadores traen el día.
  'hours', (select jsonb_agg((select count(*) from ok where source = 'app' and not golpe and extract(hour from lt) = h) order by h)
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

commit;
