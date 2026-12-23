# Deploy runbook — hosted Supabase + Cloudflare

The ordered, one-time cutover to production. The frontend is a static Vite build
served by a Cloudflare Worker; the backend is a hosted Supabase project. Do the
Supabase steps **before** the frontend step so the client has a backend to talk to.

> The app originally launched on Vercel and moved to Cloudflare in July 2026;
> [MIGRATION-CLOUDFLARE.md](MIGRATION-CLOUDFLARE.md) records that move and the
> reasoning. Nothing on Vercel remains.

> Why this doc exists: the app is invite-only *and* leans entirely on RLS +
> scheduled edge functions. Several production requirements have no local
> equivalent (custom SMTP, cron scheduling, secrets) and are easy to forget —
> the 2026-07-12 audit found the crons unscheduled and emails undeliverable.
> Follow this list top to bottom and run the verification at the end.

## 0. Prerequisites

- A hosted Supabase project (note its **project ref** — the subdomain of the API
  URL, `https://<ref>.supabase.co`).
- A [Resend](https://resend.com) account with a **verified sending domain**.
- Supabase CLI logged in (`supabase login`).

## 1. Link the project and push the schema

```bash
supabase link --project-ref <ref>
supabase db push          # applies every migration in supabase/migrations
```

⚠️ **`db push` skips a version number that prod already has, and says
nothing.** It matches by NUMBER, not by file. On 27-ago-2026 `0085_ficha_de_episodio`
never ran because prod already carried an `0085` named `inventario_steam`, pushed
from a branch that had not been merged. `supabase migration list` showed `remote`
and `supabase db diff` said "No schema changes found" — both compare numbers too.
The only thing that told the truth:

```bash
supabase db query --linked "select version, name from supabase_migrations.schema_migrations order by version desc limit 5;"
supabase db query --linked "select column_name from information_schema.columns where table_schema='public' and table_name='<tabla>';"
```

So: **after a push that adds columns, check one of the new columns is really
there** — and never push a migration from an unmerged branch, which is what took
the number in the first place.

**Cómo se repara**, si vuelve a pasar. Desde un checkout de `main`, nunca desde
el worktree de la rama —ahí ese número es otro fichero—:

```bash
supabase migration repair --status reverted <NNNN>   # solo el registro
supabase db push                                     # vuelve a pasar el fichero
```

⚠️ **Antes de reparar, mira que esa migración se pueda repetir.** `repair` es la
única palanca que hace que una ya registrada se vuelva a ejecutar, y aquí colaba
porque las de este caso usan `add column if not exists`. Una con un `insert` de
semilla o un `add constraint` sin guarda duplicaría o reventaría.

Y si verificas por la API en vez de con el SQL de arriba —que es lo que sale solo
cuando no tienes la consola a mano—, pide **dos columnas de control**: una que
exista seguro y otra inventada. Por la API un 400 no distingue «falta la columna»
de «no se lee la tabla», así que sin las dos se concluye lo que uno ya sospecha.
Con el `db query` de arriba no hace falta: `information_schema` no tiene esa
ambigüedad.

⚠️ **Do not seed prod.** `supabase/seed/dev.sql` creates demo accounts
(`password123`) and open invite codes — it's for local `supabase db reset` only.
`supabase db push` does not run it; never run `supabase db reset` against the
linked hosted DB.

## 2. Deploy the edge functions

```bash
supabase functions deploy tmdb-proxy igdb-proxy episode-refresh alerts importer export \
  friend-request-email steam-sync steam-market nintendo-sync year-recap
```

`steam-sync` y `year-recap` son las dos funciones que se despliegan **sin la reja
de JWT de la plataforma**, y no hace falta acordarse: `supabase/config.toml` lleva
su `verify_jwt = false` y la CLI lo lee. El motivo de cada una está explicado
allí; el de `year-recap`, también en [El resumen del año](#el-resumen-del-año).
En `steam-sync` la vuelta de OpenID es una navegación del navegador y no puede
llevar cabecera `Authorization` —, y la función comprueba la sesión ella misma
en todas sus otras rutas.

### El resumen del año

La página `/recap/<año>`, el enlace público `/r/<token>` y su correo (0108).
**Orden: migración → `year-recap` → frontend.** El Worker le pregunta a la función
por el título y la imagen de cada enlace.

Se calcula para **todos los invitados**. Con 8 días o más con algo llega el correo del
año; con menos, y 10 títulos importados o más en una cuenta de ese año, el de lo que
trajo; a los demás, ninguno (`supabase/functions/year-recap/recipients.ts`). La
petición no acepta destinatarios. Quien no tiene fila en `year_recaps` no ve nada.

No hay cron. Se lanza a mano, con la misma clave que usan los crons:

```bash
curl -X POST "https://<project-ref>.supabase.co/functions/v1/year-recap/send" \
  -H "Authorization: Bearer $SERVICE_KEY" -H "content-type: application/json" \
  -d '{"year": 2026}'
```

Así calcula y guarda sin mandar nada, y dice a quién le llegaría; **solo manda con
`"email": true`**. Repetirlo no manda dos veces (`emailed_at`): `"again": true` lo
fuerza **para todos**, y `"refresh": true` recalcula la foto. Usa `RESEND_API_KEY`, `RESEND_FROM`
y `APP_URL`, que ya existen; si falta alguno lo dice y no manda. Cada envío deja
su fila en `job_runs`.

⚠️ La foto se queda como estaba al calcularla. Lanzado antes del 31 de diciembre,
le faltan los últimos días hasta que se repita con `refresh`.

⚠️ **`steam-sync` e `igdb-proxy` van juntos.** La importación resuelve contra la
ruta `/by-steam` de `igdb-proxy`, que llega en 0076: desplegar solo `steam-sync`
deja las importaciones colgadas en `applying` con un 404 en `job_runs`.

`steam-market` (0088) es el inventario del mercado, y **no necesita ningún
secreto nuevo ni sale a internet**: recibe el volcado del navegador y escribe la
foto del día, y nada más. Los precios los trae otro trabajo — ver
[El cron de los precios de Steam](#el-cron-de-los-precios-de-steam), que **no va
en pg_cron** como los otros cuatro, y tampoco en una edge function.

Lo que esa función *no* hace, y conviene saber antes de que alguien lo dé por
roto: no lee inventarios. No puede. Steam estrangula
`/inventory/<steamid>/<appid>/<ctx>` por IP y contesta 429 hasta a la primera
petición desde una IP limpia, así que desde la IP compartida de una edge function
no hay nada que intentar; y `market/pricehistory` y `market/myhistory` piden la
cookie de sesión de la persona. Todo eso lo trae el recolector desde el navegador
(`app/src/features/games/steamCollector.js`) y se sube a mano por `/ingest`.

⚠️ **`nintendo-sync` e `igdb-proxy` van juntos, y con la 0104.** Lo mismo, con
la ruta `/by-name`. Y la migración 0104 renombra `steam_imports` →
`game_imports` (y `steam_import_items` → `game_import_items`, con `appid` →
`external_id`): `steam-sync` y el frontend nuevos hablan de las tablas nuevas,
así que **la 0104 va antes que las dos funciones**, y desplegar las funciones
sin ella rompe también las importaciones de Steam, no solo las de Nintendo.

⚠️⚠️ **Y la 0104 hay que empujarla EN CUANTO se fusione, no cuando toque.** El
frontend se despliega solo al fusionar; la migración no. Entre una cosa y la
otra, la pantalla de Steam —que ya funcionaba y no la ha pedido nadie— consulta
`game_imports`, una tabla que en producción todavía no existe: 404 de PostgREST
y una pantalla rota para todo el mundo. Es la única ventana de esta rama en la
que algo que ya iba deja de ir, y se cierra con un `supabase db push` de treinta
segundos. Ese `db push` va **antes** de dar la PR por cerrada, no después.

Deploy migrations before the functions. `tmdb-proxy` uses the
`is_current_user_invited()` function introduced in migration 0033 to combine
JWT/invite validation into one database round trip. Deploying the function
first would make metadata requests return 401 until the migration lands.

⚠️ **Migration 0072 and `alerts` must go out back to back**, in the same
sitting. It is the one pair where neither order is safe on its own: 0072
rewrites the primary key of `notifications_sent`, so the *old* `alerts` upserts
against a unique constraint that no longer exists and the whole run errors —
while the *new* `alerts` against the old schema asks for an `event` column that
isn't there yet. The daily cron only gets one shot at each alert: a run that
fails leaves nothing sealed, and by the next day the 24-hour window has closed
and those alerts are gone. Push the migration and deploy the function in the
same window, then check `select * from job_runs where job = 'alerts'` after the
next scheduled run.
The same order matters for 0060 (both ingest paths write `episodes.air_date`,
which that migration adds) and for 0061 (the friend-request trigger calls
`friend-request-email` through pg_net — the reverse order just means no mail
until the function lands, which pg_net swallows silently).

## 3. Set edge-function secrets

```bash
supabase secrets set TMDB_API_KEY=...        # TMDB v4 read access token (or v3 key)
supabase secrets set IGDB_CLIENT_ID=...       # Twitch app Client ID  (videojuegos)
supabase secrets set IGDB_CLIENT_SECRET=...   # Twitch app Client Secret
supabase secrets set STEAM_API_KEY=...        # Steam Web API key   (videojuegos)
supabase secrets set NINTENDO_SESSION_TOKEN=...      # cuenta de Nintendo de Reel (0104)
supabase secrets set NINTENDO_F_CLIENT_ID=...        # cliente del servicio de f
supabase secrets set NINTENDO_F_CLIENT_SECRET=...
supabase secrets set APP_URL=https://...      # origen público de la app (vuelta de Steam)
supabase secrets set STEAM_RETURN_BASE=https://<dominio>/api/steam   # proxy de la vuelta
supabase secrets set RESEND_API_KEY=...       # Resend API key
supabase secrets set RESEND_FROM="Reel <alerts@yourdomain.com>"   # verified domain
```

`TMDB_API_KEY` takes either credential TMDB issues, and the code picks the
transport from the shape: a **v4 read access token** (a JWT, `eyJ…`, on the same
API settings page as the key) goes in an `Authorization` header, a **v3 key**
(32 hex) has to go in the query string because TMDB accepts it no other way.
Prefer the token — a credential in a URL is one failed connection away from
being quoted back in an error message, which is how this one reached both the
browser and `job_runs`. Swapping the secret is enough; nothing else changes.

**IGDB (videojuegos).** IGDB es de Twitch y su API va por *client credentials*:
un solo par de credenciales del PROYECTO, no un login por usuario. Se sacan una
vez en [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps) — cuenta
de Twitch con 2FA activado, "Register Your Application", **OAuth Redirect URL**
`http://localhost` (IGDB no la usa, pero el formulario la exige) y **Client
Type: Confidential**, que es lo que habilita el botón de generar el secreto.
Sin estos dos secretos `igdb-proxy` responde 500 a todo y el modo de juegos se
queda sin catálogo; el resto de la app no se entera.

El límite de IGDB son **4 peticiones por segundo por Client ID**, compartidas
entre todos los usuarios de la app — no por usuario, como en TMDB. Por eso
`igdb-proxy` sirve siempre de la caché de `titles` y solo va a la red cuando no
hay fila o tiene más de 24 h.

**Rellenar capturas y vídeos (`/backfill-media`).** Una ficha cuyo detalle es de
antes de 0086 no tiene ni capturas ni tráiler. Se cura sola al abrirla — una
fila rancia sin ninguna de las dos espera a la red en vez de servirse tal cual —
pero de una en una. Para curarlas todas, con la clave de servicio (la
`sb_secret_…`), primero contando y luego de verdad:

```bash
curl -X POST "https://<ref>.supabase.co/functions/v1/igdb-proxy/backfill-media?dry=1" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

Sin `?dry=1` escribe, en tandas de 40 juegos por petición a IGDB y hasta 1.000
por llamada. Si `next` no es null, se repite con `?after=<next>`. `candidatos`
menos `actualizados` es lo que falló y hay que relanzar; `con_media` por debajo
de `actualizados` es normal — son juegos de los que IGDB no tiene nada.

**Steam (importar horas, 0076).** Steam va al revés que IGDB en las dos mitades,
y confundirlas es el error que cuesta una tarde:

- **La identidad es por usuario.** Steam no tiene OAuth: tiene OpenID 2.0, que
  devuelve un SteamID64 y nada más. Cada persona enlaza la suya desde
  `/games/steam` y se guarda en `profiles.steam_id`. No hay nada que configurar
  aquí, ni registro de aplicación, ni URL de redirección que dar de alta —
  OpenID 2.0 no tiene consola de desarrollador.
- **La Web API key sí es del proyecto.** `STEAM_API_KEY`, una sola para toda la
  app, y es la que convierte ese SteamID64 en la lista de juegos con sus horas.
  Se saca en [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)
  con una cuenta de Steam que tenga algo comprado (Valve no la da a cuentas sin
  compras); el dominio que pide el formulario es informativo. Sin este secreto,
  `/scan` responde 502 y la pantalla dice que Steam no ha contestado.

`STEAM_RETURN_BASE` es **dónde aterriza Steam**, y `APP_URL` es a dónde se
manda a la persona después: dos cosas distintas que es fácil confundir. Steam le
enseña a quien se identifica el `openid.realm`, y ese realm sale del origen del
`return_to`. Sin este secreto la vuelta cae directamente en la edge function y
la pantalla de Steam dice **"Sign in to `<ref>.supabase.co`"** — un dominio que
nadie reconoce, justo en la pantalla donde lo único que se juzga es si el sitio
es de fiar. Con él apuntando al proxy del Worker (`https://reel-app.com/api/steam`,
sin barra final) la pantalla dice el dominio de Reel.

Las dos mitades tienen que casar: este secreto y `RETURN_PATH` en
`app/src/worker/index.ts` describen la misma URL, y si discrepan la función
rechaza la vuelta por `return_to` y el enlace acaba en `steam=invalid`. En local
se deja sin poner: sin Worker delante, la vuelta va a la función y todo sigue
como estaba.

`APP_URL` es el origen al que Steam devuelve a la persona cuando termina
(`https://reel-app.com`, sin barra final; en local, `http://localhost:5173` en
`supabase/.env`). Es un **secreto y no la cabecera `Origin` de quien pidió el
enlace**, y esa es la diferencia entre una redirección y una redirección
abierta: `/login` la puede llamar cualquiera con sesión y con `curl`, así que si
el destino saliera de la petición, lo elegiría quien la fabricó — y encima con
una pantalla de Steam de por medio dándole apariencia de legítimo. Sin este
secreto, `/return` responde 500 y el enlace no se completa.

**El enlace de la cuenta son dos pasos, y hay que saberlo si se depura.**
`/return` NO escribe en `profiles`: solo deja en el pagaré el SteamID64 que
Valve ha confirmado y devuelve a `/games/steam?steam=confirm&n=…`; quien escribe
es `/confirm`, que exige el JWT de la sesión y que el pagaré sea suyo. El motivo
es que quien crea el pagaré elige su `user_id`: con un solo paso bastaría con
pasarle a alguien el enlace de Steam para que su cuenta acabara enlazada a otro
perfil. Un enlace que acaba en `steam=mismatch` es exactamente ese caso, y no un
fallo.

La clave viaja **en la query string**, y no hay alternativa: la Web API no
acepta cabecera. Es exactamente la situación que con TMDB acabó con el secreto
escrito en los logs, así que `steam-sync` no registra nunca una URL: todo lo que
sale por `console.error` pasa antes por su función `redact`.

**El perfil de Steam tiene que ser público.** Si "Detalles del juego" está en
privado, `GetOwnedGames` responde **200 con `{"response":{}}`** — sin error y sin
lista. La función lo distingue de una biblioteca vacía de verdad (que sí trae
`game_count`) y la interfaz lo explica con los pasos exactos, porque leído como
"no tienes juegos" manda a la persona a buscar una avería en su cuenta.

**Nintendo (importar horas, 0104).** Es el caso más raro de los tres, y hay que
entenderlo antes de tocar un secreto: **Nintendo no tiene API de bibliotecas ni
login por usuario**. La única forma de saber a qué ha jugado alguien es
preguntárselo a la API de la app Nintendo Switch Online desde dentro de esa app,
con una cuenta de Nintendo. Así que Reel tiene **una cuenta propia** que hace la
pregunta, y de cada persona solo guarda su **código de amigo** — que es público
— más el NSA ID que Nintendo devuelve al resolverlo. Es exactamente el mismo
montaje que usa Exophase.

Cuatro secretos, y el primero es el único que cuesta trabajo:

- **`NINTENDO_SESSION_TOKEN`** — el de la cuenta bot. Dura unos **dos años** y se
  saca **una sola vez y a mano**, porque el ida y vuelta del login de Nintendo
  termina en una redirección a `npf71b963c1b7b6d119://auth#session_token_code=…`
  que ningún navegador puede seguir; se copia el enlace y se cambia el código por
  el token. La forma cómoda es
  [nxapi](https://github.com/samuelthomas2774/nxapi) (`nxapi nso auth`), que
  guarda el token en su fichero de datos. Sin este secreto, todas las rutas
  responden 502.
- **`NINTENDO_F_CLIENT_ID`** y **`NINTENDO_F_CLIENT_SECRET`** — para el servicio
  que calcula el parámetro `f`. Se registran en
  [nxapi-auth.fancy.org.uk/oauth/clients](https://nxapi-auth.fancy.org.uk/oauth/clients)
  con el ámbito `ca:gf ca:er ca:dr`. Si el servicio de `f` se aloja en casa y no
  pide credenciales, se dejan sin poner y se llama sin cabecera.
- **`NINTENDO_USER_AGENT`** (opcional, con defecto) — nombre, versión y forma de
  contactar. Lo exige el servicio de `f` en su README, y no es cortesía: es cómo
  su dueño sabe a quién avisar cuando algo se rompe.

`NINTENDO_F_API_URL` y `NINTENDO_F_TOKEN_URL` existen para poder cambiar de
servicio sin tocar código, y sus defectos son los públicos.

⚠️ **El servicio de `f` es un tercero y ve un token nuestro.** Entrar en la API
de Coral exige un HMAC que solo sabe calcular la app de Nintendo de verdad
corriendo en un Android; `nxapi-znca-api` la ejecuta en un móvil con Frida y la
calcula a partir del `id_token` que se le manda. Ese token es el de la **cuenta
bot de Reel** — nadie del grupo tiene cuenta de Nintendo enlazada aquí, solo un
código de amigo — pero conviene saber que sale de nuestra infraestructura. El
servicio se puede autoalojar; el README de `nxapi-znca-api` explica cómo.

⚠️ **La versión de la app de Nintendo no se escribe a mano.** Nintendo rechaza un
`f` generado con una versión distinta de la que dice la cabecera
`X-ProductVersion`, y la app se actualiza sola. `coral.ts` la pregunta al
`/config` del servicio de `f` y la cachea por isolate: si un día todo devuelve
9403, mirar ahí antes que a los secretos.

**El registro de juego de cada persona tiene que estar en "Todos".** En la
Switch: Configuración de la consola → Usuario → su cuenta → Ajustes del registro
de juego. Sin eso Nintendo no se lo enseña a nadie más que a ella, y `/scan`
termina con `error = 'private'` — que la pantalla explica con esos pasos exactos,
porque leído como "no has jugado a nada" manda a alguien a buscar una avería que
no existe. Y un aviso que no es avería: **Nintendo solo lista el registro
reciente**, no todo lo jugado; lo que falte aparece en cuanto se juegue.

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected
automatically. Without `RESEND_FROM` the alerts function **skips email** (it will
not fall back to resend.dev, which only delivers to the account owner), and so
does `friend-request-email` — both record the skip in `job_runs` rather than
sending from an address nobody receives.

`friend-request-email` is called by a database trigger through pg_net, which
reads the service-role key from Vault under the name `episode_refresh_service_key`
— **the same secret the crons use**, the one `supabase/deploy/schedule-jobs.sql`
creates in step 5 below. Provision that and the trigger is wired; there is no
second secret to create.

It has to be spelled that way and not the obvious `service_role_key`: the name is
inherited from the first cron that needed it, and nothing in this project has ever
held a secret by any other name (the long comment at step 2 of `schedule-jobs.sql`
has the history). Migration `0070_friend_request_email_vault_name.sql` exists
precisely because `0061` got this wrong, and the failure is invisible — the lookup
returns NULL, the mailer's `if v_key is null then return` guard fires, and there is
no `job_runs` row, no pg_net request, and nothing in `net._http_response` to find.
The in-app notification keeps working throughout, so it reads as a broken mailer
rather than a missing secret. If friend-request mail ever goes quiet, check the
name first:

```sql
select name from vault.secrets;   -- expect episode_refresh_service_key
```

## 4. Configure Auth (hosted dashboard → Authentication)

- **URL Configuration**: set **Site URL** to the app's public domain and add it
  (plus `http://localhost:5173` for local) to **Redirect URLs**. Magic-link and
  OAuth redirects fail without this. Prune stale origins here whenever the app
  moves host — a redirect allowlist that still names a dead domain is a loose end.
  The list must cover `/recap/*` too: someone who opens the yearly-recap email
  signed out comes back to their recap, and without it they land on the home page.
- **SMTP (required for real users)**: Auth → **SMTP Settings** → enable custom
  SMTP using your Resend SMTP credentials from the verified domain. Supabase's
  built-in mailer is test-only, rate-limited to a few/hour, and on newer projects
  **only delivers to project team members** — friends would never get a login
  link. Raise the auth email rate limit while you're here.
- **Signup stays enabled** (`enable_signup = true`). The invite gate is enforced
  server-side (migration 0027 + the edge functions' `is_invited` check), so an
  un-invited account can log in but can do nothing. Disabling signup would block
  invited friends from creating an account to redeem their code.
- **Google (optional)**: only if you want it — enable the Google provider here,
  then build the client with `VITE_GOOGLE_AUTH=true` (otherwise the button is
  hidden by design; see LoginPage).

## 5. Schedule the cron jobs

The daily `episode-refresh`, `discover-warm`, `igdb-warm` and `alerts` jobs have
**no automatic scheduling** — nothing in the migrations sets them up. Provision them
once:

1. Open `supabase/deploy/schedule-jobs.sql`.
2. Replace `<PROJECT_REF>` (every job) and `<SERVICE_ROLE_KEY>` (Vault step) —
   for the second one read [Which service key](#which-service-key) first, it is
   not the one the name suggests.
3. Run it in the hosted **SQL Editor**.

Then confirm:

```sql
select jobname, schedule, active from cron.job;   -- expect all four, active
```

### El cron de los precios de Steam

El quinto trabajo periódico **no vive en pg_cron**: es
`.github/workflows/steam-prices.yml`, y se enciende solo en cuanto el repo tenga
sus dos secretos de Actions (`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` — la
`sb_secret_…`, ver abajo).

**Está en un runner porque Steam elige por IP a quién le contesta, y a Supabase
no le contesta.** La misma petición a `market/priceoverview`, el 27-08-2026,
contra producción:

| desde dónde | respuesta |
|---|---|
| una edge function de Supabase | **429 a la primera**, cero precios |
| un runner de GitHub | 5 de 5 con 200 y precios reales |
| una IP doméstica | 12 seguidas sin un corte |

La primera versión de esto era una ruta `/prices` de `steam-market` llamada en
bucle, y habría devuelto ceros todas las noches sin que nada fallara. Por eso el
workflow abre con un paso que vuelve a tomar esa medida en cada ejecución: el día
que Steam cambie de idea, estará en el registro y no habrá que deducirlo.

Comprobarlo después del primer despliegue: en la pestaña Actions, que
`steam-prices` haya corrido y que su salida diga `Refrescados N`. Si dice
`Refrescados 0, cortado por Steam`, mira el primer paso — si ahí sale 429, es la
IP del runner y no el guión, y lo que quede se refresca al día siguiente por
orden de rancio.

### El cron de las notas de Steam y Metacritic

El sexto trabajo tampoco vive en pg_cron y es hermano del anterior, por la misma
razón y con los mismos dos secretos: `.github/workflows/steam-notes.yml`, guión
en `scripts/steam-notes`, todos los días a las 4:40 UTC.

Llena `titles.steam_reviews` y `titles.metacritic` de los juegos que tienen
`steam_appid`. Antes las pedía igdb-proxy al abrir cada ficha (0086), o sea
desde la IP a la que Steam no le contesta — y **el fallo era mudo**:
`notasDeSteam` omite la clave cuando algo no responde, el upsert no toca la
columna, la ficha se abre igual y las dos notas simplemente no aparecían nunca.
A eso se sumaban los juegos que entraron en tanda (inventario de Steam, export
de InfiniteBacklog), que ni lo intentaban.

Dos peticiones por juego —`appreviews` y `appdetails?filters=metacritic`— con
tres segundos de hueco, porque el techo de la tienda es del orden de doscientas
cada cinco minutos. De ahí el tope de 400 juegos por pasada: el atasco de los
que nunca han tenido nota se drena a tandas, y cada juego ya preguntado no
vuelve a la cola hasta siete días después (`STALE_MS` en `lib.ts`).

La contabilidad es una columna nueva, `titles.steam_notes_refreshed_at` (0089),
y **no** `last_refreshed_at`: esa segunda significa «cuándo se trajo el detalle
de IGDB» y es la que decide si igdb-proxy sirve la caché, así que escribirla
desde aquí congelaría las fichas.

Comprobarlo después del primer despliegue: en Actions, que la salida diga
`Escritos N`. `Escritos 0, cortado por Steam` con un 429 en el primer paso es la
IP del runner, no el guión, y lo que quede va al día siguiente. En la base:

```sql
select count(*) filter (where steam_notes_refreshed_at is null) as sin_preguntar,
       count(*) filter (where metacritic is not null)           as con_metacritic,
       count(*) filter (where steam_reviews is not null)        as con_resenas
  from titles where kind = 'game' and steam_appid is not null;
```

### El cron del Metascore de consola (RAWG)

El séptimo trabajo, también en Actions: `.github/workflows/rawg-metacritic.yml`,
guión en `scripts/rawg-metacritic`, todos los días a las 5:10 UTC — después del
de Steam, para que lo que aquel acabe de rellenar ya no entre en esta cola.

Existe porque la nota que trae `steam-notes` viaja **dentro de la ficha de
tienda de Steam**, y lo que Nintendo no vende ahí no tiene ficha: los 97 juegos
de consola de la biblioteca se quedaban con la celda vacía aunque Metacritic sí
los hubiera puntuado (Breath of the Wild tiene un 97). RAWG publica el Metascore
de consola con una clave gratuita, y de ahí salen.

**Un secreto más**: `RAWG_API_KEY`, de [rawg.io/apidocs](https://rawg.io/apidocs).
Sin él el guión se planta en la primera línea. El plan gratuito son 20.000
peticiones al mes y esto gasta una por juego, con tope de 300 por pasada.

Tres reglas que hay que conocer antes de tocar nada de esto:

1. **Steam manda donde llega.** Este cron solo mira juegos sin nota, o con nota
   suya. La columna `titles.metacritic_source` ('steam' | 'rawg') es lo que lo
   hace posible.
2. **Y Steam no pisa lo que este escriba**: `steam-notes` solo escribe un null
   encima si la nota que había era suya. Sin esa condición, un juego sin
   Metascore en la tienda le borraría cada semana lo que RAWG hubiera puesto —
   en silencio, y sin que ninguna pasada pareciera fallar.
3. **El emparejamiento es por nombre + consola + año**, porque RAWG no comparte
   id con IGDB. Con una excepción medida: una EDICIÓN (`… - Nintendo Switch 2
   Edition`, `… : Classic Edition`) se busca por el nombre del juego a secas y
   hereda su Metascore, porque es el mismo juego reenvasado y las dos señales
   que lo distinguirían —consola y año— son justo las que cambian. Un
   `Remastered` o un `Remake` NO hereda: la crítica los puntúa aparte. Unir solo por nombre daba notas de OTRO juego (el Tetris de
   móvil de 2011 al Tetris de Game Boy). Los casos están en la matriz del guión,
   con las respuestas reales de la API. Un juego que no se pueda emparejar con
   seguridad se queda sin nota, a propósito.

**Dos relojes, no uno**: un juego ya emparejado se vuelve a mirar al mes
(`STALE_MS`) y uno que NO se pudo emparejar, a la semana (`REINTENTO_MS`). No es
un ajuste fino: lo que puede cambiar en el segundo caso no es el dato de RAWG,
es el código que lo busca. El 28-08-2026 la regla de las ediciones se desplegó
con 24 juegos sin emparejar y no alcanzó a ninguno —todos con la marca de esa
mañana— y hubo que borrarla a mano contra producción:

```sql
update titles set rawg_refreshed_at = null
 where kind = 'game' and rawg_id is null and rawg_refreshed_at is not null;
```

Ese `update` sigue siendo la palanca para forzar un reintento inmediato, pero
con la semana ya no hace falta esperarlo: la siguiente mejora entra sola.

**Cuando el nombre no coincide y da igual lo que se afine**: `titles.rawg_id` se
puede fijar a mano y el cron lo respeta para siempre (a partir de ahí pide la
ficha por id y no busca). Es lo que se hizo con PUBG: Battlegrounds (RAWG lo
tiene como PlayerUnknown's Battlegrounds, id 10142) y con Tales from the
Borderlands (id 2100). Medido sobre los 21 que no emparejaban: solo esos dos y
uno más tenían Metascore siquiera, así que fijar a mano salía más a cuenta que
un tramo de emparejamiento por parecido — que es además por donde se cuelan las
notas de otro juego.

**Atribución**: el plan gratuito de RAWG exige el crédito visible donde se use
su dato. Está al pie de la ficha del juego y solo aparece cuando la nota es
suya. Si se quita el crédito, hay que quitar el cron.

Después del primer despliegue, en la base:

```sql
select metacritic_source, count(*) from titles
 where kind = 'game' and metacritic is not null group by 1;
```

### Which service key

Every one of these functions authenticates a caller as the cron by comparing the
bearer token against its own injected `SUPABASE_SERVICE_ROLE_KEY`, byte for byte
(`isCron` in tmdb-proxy, the 401 guard in episode-refresh). So the only value
that works is whatever Supabase injects — and since the project moved to the new
API key system, that is the **`sb_secret_…` secret key**, not the legacy
`service_role` JWT the dashboard still shows under Project Settings → API.

Measured against `tmdb-proxy/warm` on 2026-08-24:

| what you send | what comes back |
|---|---|
| `sb_secret_…` | `{"ok":true,"summary":{…}}` |
| legacy `service_role` JWT (CLI) | `{"error":"not invited"}` — reaches the function, fails the comparison |
| legacy `service_role` JWT (dashboard) | `{"code":"UNAUTHORIZED_LEGACY_JWT"}` — never reaches it |

The middle row is the cruel one: a 403 that reads like an invite-gate problem
when it is actually the wrong key.

#### The same mistake, seen from GitHub Actions

The **repo secret** of the same name is a second copy of this value, and it can
drift from the function's without anything saying so. Measured on 2026-08-29,
the `steam-prices` job had been failing every night like this:

```
608 filas de inventario, 600 precios guardados, 608 por refrescar.
curl: (22) The requested URL returned error: 401
{"error":"unauthorized"}
```

Those two lines together are the fingerprint, and the first one is what makes it
confusing: **the script read the tables fine and only the function refused it.**
PostgREST accepts both the legacy `service_role` JWT and the `sb_secret_…` one,
so a stale secret reads and writes rows all night and looks healthy; the edge
functions compare byte for byte, so only they notice. `isService` even checks the
length first, and the two keys are nowhere near the same length.

So: `{"error":"unauthorized"}` from a `/snapshot`-style route, with the same job's
database work succeeding above it, means the **Actions secret** holds the legacy
JWT. Fix it in Settings → Secrets and variables → Actions, with the value below.
Nothing in the code needs to change, and the cost of leaving it is invisible —
for `steam-market/snapshot` it is the daily portfolio photo, so the chart quietly
falls back to the rebuilt series (migration 0092) and shows one recorded day
where it should show hundreds.

Get the right one without it touching your history:

```bash
SR=$(supabase projects api-keys --project-ref <ref> --reveal -o env | grep '^SUPABASE_DEFAULT_KEY=' | cut -d= -f2- | tr -d '"')
```

`SUPABASE_DEFAULT_KEY` is the `sb_secret_…` one. The `tr -d '"'` is not optional:
`-o env` quotes its values, and the quotes travel inside the header and come back
as `UNAUTHORIZED_INVALID_JWT_FORMAT`.

⚠️ The live project's Vault already holds a working value — the crons run green
daily, check `job_runs`. Only re-run the Vault step if you are provisioning a new
project or the crons have actually stopped; seeding it with the legacy JWT would
break all three at once, and the 401 dies inside `net._http_response` where
nobody is looking.

`schedule-jobs.sql` also fires two one-time calls:

- `episode-refresh?force=1`, which recomputes every followed title's derivations
  (aired_count, upcoming_season_…) immediately instead of waiting for the daily
  run to reach it. Re-run that curl (step 7) any time — each invocation covers a
  few hundred titles before the wall guard stops it, oldest-refreshed first, so a
  full library takes several.
- `tmdb-proxy/warm`, which fills the Explore discovery caches. Skipping it isn't
  harmful, only slow: the first person to open Explore rebuilds them instead,
  and a cold `popular-now` costs ~80 sequential TMDB fetches.
- `igdb-proxy/warm`, the same thing for the games mode's four grids. Here
  skipping it costs more than time: IGDB rate-limits the whole project to four
  requests per second, shared by every user, so a cold Explore competes with
  everyone else's searches and game sheets.

IMDb ratings are not part of this job at all — they come from the hourly
`imdb-ratings` GitHub Action (see ARCHITECTURE → Metadata cache), which needs the
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` **repo secrets** rather than
Supabase function secrets.

### One-off backfills (run in rounds, driven by the data)

Fire these **from the SQL editor**, the way the cron does — `net.http_post` with
the key read out of the Vault. A `curl` works too, but it needs the *right* key
in your shell: see [Which service key](#which-service-key) — this paragraph used
to say the `sb_secret_…` one was not it, and that is now backwards. The Vault
secret's name is `episode_refresh_service_key` — what `schedule-jobs.sql` creates
and what every caller now reads — and not the obvious `service_role_key`, which
no project here has ever held.

```sql
select name from vault.secrets;   -- expect episode_refresh_service_key
```

```sql
select net.http_post(
  url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/episode-refresh?backfillImdbIds=1',
  headers := jsonb_build_object(
    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'episode_refresh_service_key'),
    'Content-Type', 'application/json'
  ),
  body    := '{}'::jsonb
);
-- the response lands here a moment later; 401 usually means the secret name is wrong
select status_code, content from net._http_response order by id desc limit 1;
```

Each round works until the runtime stops it and commits as it goes, so re-running
is always safe — but these rounds are killed on the runtime's CPU limit **before**
they write their `job_runs` row (observed: ~2 min in, ~260 titles done, no log
line). Judge progress by the counts, never by the run log:

```sql
-- re-fire until it stops falling
select count(*) from titles where imdb_id is null;
select count(*) from episodes where season_number > 0 and tmdb_vote_average is null;
```

1. **`?backfillImdbIds=1`** — `imdb_id` across the whole cache, series y cine.
   Without it the ratings importer cannot see a title at all, which is why
   titles nobody follows had no episode graph — y por qué las películas de
   Explorar salían sin nota, ya que solo el detalle completo escribe el id.
   ~260 títulos por ronda, así que unos cuantos miles llevan varias. Desde 0080
   hay un cron horario (`imdb-id-backfill-hourly`) que las va dando solo; estas
   llamadas a mano sirven para acelerarlo. Lo que se queda en null es real:
   títulos sin id en TMDB, más algún tmdb_id borrado (un 404) — y esos llevan
   sello (`imdb_id_checked_at`), así que salen de la cola un mes en vez de
   comerse cada ronda. Para ver lo que queda DE VERDAD por preguntar:

   ```sql
   select count(*) from titles
    where imdb_id is null and kind in ('tv','movie')
      and (imdb_id_checked_at is null or imdb_id_checked_at < now() - interval '30 days');
   ```
2. **`?force=1&allSeasons=1`** — per-episode TMDB scores on the older seasons the
   daily run never touches. The heavier of the two.

## 6. Deploy the frontend (Cloudflare Workers)

- Cloudflare dashboard → **Workers & Pages → Create → Connect a repository**.
- **Worker name** `reel` — it must match `name` in `app/wrangler.jsonc` or the
  build fails. **Root directory** `app`. **Build command**
  `npm run check && npm run build` (lint + unit tests gate the deploy).
  Deploy command: `npx wrangler deploy`. The SPA fallback lives in
  `wrangler.jsonc` (`not_found_handling`), not in a rewrite file.
- Build variables — **Settings → Build → Build Variables and Secrets**, *not*
  the runtime "Variables & Secrets": Vite inlines them at build time.
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_GOOGLE_AUTH=true`
  only if you enabled Google in step 4.
- Do **not** set `VITE_DEV_AUTOLOGIN_*` — dev-only, and inert in a prod build
  anyway (`import.meta.env.DEV` is false).
- Nothing to set by hand for the Steam-return proxy: `SUPABASE_URL` — what
  `src/worker/steamReturn.ts` forwards to — is declared in `wrangler.jsonc` and
  ships with the Worker.

  ⚠️ It was first set as a runtime **Secret** in the dashboard, and the very
  next Workers Build dropped it: the route answered `SUPABASE_URL not
  configured` and nothing in the build said why (27-Aug-2026). Config that the
  repo declares survives a deploy; config that only lives in the console depends
  on nobody overwriting it. And this value is not a credential — it is the
  public project origin, already inlined in the browser bundle by Vite.

⚠️ Missing build vars do **not** fail the build: it goes green and serves a
blank app from a vendor-only bundle (~30 KB of JS). Verify by bundle size
(~800 KB+), never by the green check. Full setup, DNS and the custom-domain
steps: [MIGRATION-CLOUDFLARE.md](MIGRATION-CLOUDFLARE.md).

## 7. Verify (do all of these before inviting anyone)

- [ ] Magic-link login works **to a non-team email address** (proves custom SMTP).
- [ ] A fresh signup is walled at `/invite` until it redeems a code, and can't
      write data before then (invite gate).
- [ ] Manually invoke each cron once and check the JSON report. A
      `{"error":"not invited"}` here means you used the legacy JWT rather than
      the `sb_secret_…` key, not that anything is wrong with the deploy — see
      [Which service key](#which-service-key).
      ```bash
      SR=$(supabase projects api-keys --project-ref <ref> --reveal -o env | grep '^SUPABASE_DEFAULT_KEY=' | cut -d= -f2- | tr -d '"')
      curl -X POST https://<ref>.supabase.co/functions/v1/episode-refresh \
        -H "Authorization: Bearer $SR"
      curl -X POST https://<ref>.supabase.co/functions/v1/alerts \
        -H "Authorization: Bearer $SR"
      # expect {"ok":true,"summary":{"trending":24,"popular-now":48,…}} — a zero
      # or an "error: …" string in any slot means that cache stayed cold.
      # It is also the TMDB credential check: every slot at zero is TMDB
      # rejecting TMDB_API_KEY.
      curl -X POST https://<ref>.supabase.co/functions/v1/tmdb-proxy/warm \
        -H "Authorization: Bearer $SR"
      # Y el del modo Videojuegos, que es el mismo informe contra IGDB:
      # {"ok":true,"summary":{"anticipated":60,"new":60,"popular":60,"top-rated":60}}
      # Los cuatro a cero es Twitch rechazando IGDB_CLIENT_ID/SECRET.
      curl -X POST https://<ref>.supabase.co/functions/v1/igdb-proxy/warm \
        -H "Authorization: Bearer $SR"
      ```
- [ ] After ~a day (or a manual run), `select jobname, status, return_message
      from cron.job_run_details order by start_time desc limit 5;` shows
      `succeeded`.
- [ ] A test alert email actually arrives (verified sender + SMTP).
- [ ] After the crons run, `select job, ok, started_at, summary from public.job_runs
      order by started_at desc limit 10;` shows a recent `ok = true` row for each job.
      (Glance at this weekly — a silently-failing daily job shows up here.)
