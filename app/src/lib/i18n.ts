import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { type LanguageName } from "@/lib/settings";
import { dateLocale, isEs, lang } from "@/lib/locale";
// La aritmética del paginado vive en lib/paging desde que la biblioteca
// necesitó lo mismo que este mapa; su matriz está en paging.test.ts.
import { restOffsets } from "@/lib/paging";
import { useAuth } from "@/features/auth/AuthProvider";
import type { SteamReviewLabel } from "@/domain/steamReviews";

/* Lightweight es/en localization (settings.language).
   - t("English text") looks the string up in the DICT below; unknown strings
     fall back to English, so untranslated corners degrade gracefully.
   - The language is constant for the lifetime of the page: the settings sheet
     reloads the app after switching, so t() can read getSettings() once per
     call without any subscription plumbing.
   - Show titles: canonical DB columns stay English; 0046 adds name_es filled
     by tmdb-proxy/episode-refresh. useEsNames() loads one tmdb_id→name_es map
     and locName() resolves a display name; components that hold a full
     TitleRow use its name_es directly instead. */

/* The locale primitives live in lib/locale.ts — this module pulls in the
   Supabase client for useEsNames, and formatting a date shouldn't drag that in.
   Re-exported here so the many existing `from "@/lib/i18n"` imports still find
   them, and imported because the dictionary lookups below use them too. */
export { dateLocale, isEs, lang };

/* One dictionary per non-English language, keyed by the English source string.
   English is the key set, so it needs no dictionary. A missing language or a
   missing key falls back to the English key — untranslated corners degrade to
   English rather than break.

   To add a language: add it to LanguageName (settings.ts), drop a `const FR = {…}`
   below with the same keys, register it in DICTS, and add its GENRES map. Nothing
   else in the app changes — every user-facing string already routes through t(). */
const ES: Record<string, string> = {
  // ---- Shell / nav ----
  "Tonight": "Esta noche",
  "Explore": "Explorar",
  "Calendar": "Calendario",
  // The nav tab into My Shows' "Sin empezar" bucket — named after the bucket it
  // opens rather than after the English word, so the tab and the chip it lands
  // on say the same thing.
  "Watchlist": "Sin empezar",
  "Friends": "Amigos",
  /* El botón «···» del carril de pestañas, que guarda las que no caben. */
  "More tabs": "Más pestañas",
  "My Shows": "Mis series",
  "History": "Historial",
  "Search": "Buscar",
  "Notifications": "Notificaciones",
  "Settings": "Ajustes",
  /* Ajustes: con qué pantalla abre la app. "Se abre en" y no "Pantalla de
     inicio", que en un móvil es el escritorio del sistema. */
  "Opens on": "Se abre en",
  "Reel opens on this mode's front page.": "Reel se abre por la portada de ese modo.",
  "Your profile": "Tu perfil",

  // ---- Common ----
  "Loading…": "Cargando…",
  "Done": "Hecho",
  "Reset": "Restablecer",
  "Undo": "Deshacer",
  "See all": "Ver todo",
  "Add": "Añadir",
  "Remove": "Quitar",
  "Details": "Detalles",
  "Mark watched": "Marcar visto",
  "episodes": "episodios",
  "episode": "episodio",
  "shows": "series",
  "show": "serie",
  "friends": "amigos",
  "friend": "amigo",
  "Page": "Página",
  "of": "de",
  "Prev": "Anterior",
  "Next": "Siguiente",
  "now": "ahora",
  // Counting fragment ("· 3 vistos" under a collapsed calendar batch), so plural
  // — the singular "visto" sense stays inline in FriendPage's watching card.
  "watched": "vistos",
  "Find": "Buscar",
  "Accept": "Aceptar",
  "Decline": "Rechazar",
  "Copied": "Copiado",
  "Copy link": "Copiar enlace",
  // Rail arrows and the search dialog: invisible unless you're on a screen
  // reader, which is exactly why they were the last English left.
  "Scroll left": "Desplazar a la izquierda",
  "Scroll right": "Desplazar a la derecha",
  "Search shows": "Buscar series",

  // ---- Cine ----
  // El conmutador de la barra y lo que solo existe en el modo Movies. "TV" y
  // "Movies" son etiquetas de dos palabras que se leen igual en español, pero
  // pasan por t() como todo lo demás: si mañana alguien quiere "Cine", el
  // cambio es una línea aquí y no una cacería por los componentes.
  "Medium": "Medio",
  "TV": "Series",
  "Movies": "Cine",
  /* "Mis películas" y no "Mi cine", aunque el MODO se llame Cine. El modo es
     un sitio —una sección de la app— y ahí "Cine" funciona; esto es una lista
     de cosas tuyas, y lo que hay en ella son películas, igual que en "Mis
     series" y "Mis juegos" hay series y juegos. "Mi cine" nombraba el sitio
     otra vez en vez de nombrar lo que guardas. */
  "My Movies": "Mis películas",
  /* Videojuegos. "Sin final" y no "En curso" para 'ongoing': lo que dice no es
     que lo estés jugando ahora —eso es "Jugando"— sino que el juego no se
     acaba. Un CS que llevas un año sin tocar sigue sin tener final. */
  "My Games": "Mis juegos",
  "IGDB via Reel proxy": "IGDB vía el proxy de Reel",
  "Games": "Juegos",
  "Game": "Juego",
  "Game details": "Ficha del juego",
  "Playing": "Jugando",
  "Backlog": "Pendientes",
  "Ongoing": "Sin final",
  "Dropped": "Abandonados",
  "Play state": "En qué punto estás",
  "Time played": "Tiempo jugado",
  "Hours played": "Horas jugadas",
  "Games finished": "Juegos terminados",
  "Games in your list": "Juegos en tu lista",
  "hours": "horas",
  "of {total}": "de {total}",
  "Mark finished": "Marcar terminado",
  /* Clave propia y no "Finished", que dice «Terminadas» — la de las series. Es
     el mismo apaño que "Finished it" de 0078, con el prefijo "games:" que ya
     usan las pestañas porque aquí la traducción es la palabra sola. */
  "games: Finished": "Terminado",

  /* ---- Los cubos de la biblioteca de Juegos ----
     Tres de los siete llevaban las claves compartidas con Series, y en español
     eso los dejaba hablando de un juego en femenino: «Terminadas», «Próximas»,
     «Todas». Las otras cuatro no lo notaban —«Jugando», «Pendientes», «Sin
     final» y «Abandonados» ya son de aquí y ya están en masculino—, que es
     justo por lo que llevaba tanto sin verse.

     Prefijo largo y no "games: " a secas porque "games: Finished" ya está
     cogida ahí arriba: esa es el ESTADO de un juego en su ficha —«Terminado»,
     en singular— y esta es el nombre de un montón, que va en plural como sus
     seis vecinas. Dos palabras distintas para dos sitios distintos.

     Series y Cine se quedan con las claves sin prefijar: una serie SÍ es
     «Terminada» y una película «Próxima». Aquí no hay nada que arreglarles. */
  "games bucket: Finished": "Terminados",
  "games bucket: Upcoming": "Próximos",
  "games bucket: All": "Todos",
  "Tap to clear": "Toca para quitarlo",
  "Platforms": "Plataformas",
  /* El selector de 0083. "En cuál lo juegas" y no "Plataforma": la fila de
     abajo también son plataformas, y lo que separa a las dos no es la palabra
     sino de quién habla cada una — las del juego y la TUYA. */
  "You play it on": "En cuál lo juegas",

  /* ---- La ficha ampliada de un juego (0086) ----
     "My rating" no está aquí: lo trajo antes la ficha de serie y es la misma
     frase, con el mismo rótulo, sobre la misma caja de acento. */
  "Status": "Estado",
  "Platform": "Plataforma",
  "Not set": "Ninguna",
  "Not owned": "No lo tengo",
  "Add it to your library first": "Añádelo a tu biblioteca primero",
  "Play trailer": "Ver el tráiler",
  "View on Steam": "Ver en Steam",
  "Official site": "Web oficial",
  "Developer": "Desarrollador",
  "Publisher": "Distribuidora",
  /* "Genres" ya está más abajo, en los filtros de Explorar. */
  "Modes": "Modos",
  "{votes} reviews": "{votes} reseñas",
  /* Time to beat. Los rótulos NO se traducen del inglés de IGDB ("Hastily",
     "Normally", "Completely"): esas palabras describen al jugador y aquí lo que
     se compara son tres duraciones, así que se nombran por lo que son. */
  "Rushed": "Rápido",
  "Normal": "Normal",
  "Completionist": "Al 100 %",
  "My playtime": "Mis horas",
  "{n} estimates from IGDB": "{n} estimaciones de IGDB",
  "hours played": "horas jugadas",
  /* Los modos de juego, tal y como los nombra IGDB. Sin clave para los que no
     salen traducidos: t() cae al inglés y eso es mejor que una traducción a
     medias que solo cubra los cuatro más comunes. */
  "Single player": "Un jugador",
  "Multiplayer": "Multijugador",
  "Co-operative": "Cooperativo",
  "Split screen": "Pantalla partida",
  "Massively Multiplayer Online (MMO)": "MMO",
  "Battle Royale": "Battle royale",
  /* La escala de reseñas de Steam, con sus tramos. Prefijadas porque
     "Positive" a secas colisionaría con cualquier otro uso de la palabra. */
  "steam: Overwhelmingly Positive": "Extremadamente positivas",
  "steam: Very Positive": "Muy positivas",
  "steam: Positive": "Positivas",
  "steam: Mostly Positive": "Mayormente positivas",
  "steam: Mixed": "Mixtas",
  "steam: Mostly Negative": "Mayormente negativas",
  "steam: Very Negative": "Muy negativas",
  "steam: Overwhelmingly Negative": "Extremadamente negativas",
  "steam: Negative": "Negativas",
  "mark as where you play it": "marcar como donde lo juegas",
  "where you play it — tap to clear": "donde lo juegas — toca para quitarlo",
  "Library": "Biblioteca",
  /* Esta noche, en juegos. El héroe no dice "elige juego": un juego empezado se
     retoma, y elegir es lo que se hace en la pestaña Pendientes. De ahí que
     reutilice "Pick up where you left off", que ya existe en el Esta noche de
     series y dice exactamente eso. */
  "Start something": "Empieza algo",
  "Just out": "Recién salidos",
  /* Lanzamientos, la pantalla. Claves con prefijo y no las de cine ("Releases"
     → "Estrenos") porque en juegos la palabra es otra: un juego no se estrena,
     sale. Como toda clave con prefijo, lleva su entrada inglesa abajo para que
     el prefijo no llegue nunca a la pantalla. */
  "games: Releases": "Lanzamientos",
  "games: My releases": "Mis lanzamientos",
  "games: Announced": "Anunciados",
  /* La portada del modo. "Esta noche" es la pregunta de series y de cine, no la
     de esta pantalla: aquí no se elige nada —el héroe sale de pickResume— y una
     partida no cabe en una noche. "A jugar" conserva lo único que "Esta noche"
     hacía bien, que es invitar en vez de nombrar la pantalla. */
  "games: Tonight": "A jugar",
  "No date yet": "Sin fecha",
  "No releases in the games you follow.": "Ningún lanzamiento en los juegos que sigues.",
  /* Explorar, en juegos. "Más esperados" y no "Tendencias": IGDB no publica
     nada parecido a lo que la gente juega esta semana, y sí `hypes`, que es
     cuánta gente sigue un juego SIN SALIR. Resulta ser además la pregunta que
     más se hace de los videojuegos. */
  "Most anticipated": "Más esperados",
  "New releases": "Novedades",
  "No games on those platforms here.": "Aquí no hay juegos de esas plataformas.",
  "Nothing to show right now.": "Nada que enseñar ahora mismo.",
  "Nothing out recently.": "Nada recién salido.",
  "Nothing announced in the games you follow.": "Nada anunciado en los juegos que sigues.",
  "Nothing on the go — hit {key} and add a game.":
    "No tienes nada entre manos — pulsa {key} y añade un juego.",
  /* Steam (0076). "Lo tengo" y no "En propiedad": lo que responde es la
     pregunta que uno se hace en la tienda con el móvil en la mano, y esa
     pregunta se hace con esas tres palabras. */
  "Owned": "Lo tengo",
  "from Steam": "de Steam",
  // El crédito que pide la licencia gratuita de RAWG (0090), en la ficha del juego.
  "Critic score via": "Nota de la crítica vía",
  /* El inventario del mercado (0088). Dos decisiones de vocabulario que se
     repiten abajo y conviene dejar dichas:

     · "Worth" es «Vale» y "Sells for" es «Se vende por». No son sinónimos: el
       primero es la mediana de lo que se ha vendido de verdad y el segundo el
       listing más barato que hay puesto ahora. Toda la pantalla se apoya en que
       esa diferencia se lea de un vistazo, así que no pueden llamarse las dos
       "precio".
     · "Made trading" es «Sacado con el mercado» y no «Ganado»: el saldo de la
       cartera de Steam no se puede sacar, y «ganado» sugiere un ingreso. */
  "Market inventory": "Inventario del mercado",
  "Inventory": "Inventario",
  "Bring your Steam games into Reel": "Trae tus juegos de Steam a Reel",
  "Reel reads the games you own and the hours you've played, and shows you a list before writing anything. Start it with \"Look at my Steam library\" up there.":
    "Reel lee los juegos que tienes y las horas que les has echado, y te enseña la lista antes de escribir nada. Se arranca con «Mirar mi biblioteca de Steam», ahí arriba.",
  "Item": "Objeto",
  "How many": "Cuántos",
  "Worth": "Vale",
  "Sells for": "Se vende por",
  "Cost": "Costó",
  "Total": "Total",
  "Total value": "Valor total",
  "Unit price": "Precio por unidad",
  "Name": "Nombre",
  "Filter by name": "Filtrar por nombre",
  "Show hidden": "Ver ocultos",
  "Nothing here has a price yet, so it is all hidden. Turn on «Show hidden» to see it.":
    "Todavía no hay precio de nada, así que está todo oculto. Enciende «Ver ocultos» para verlo.",
  "Nothing matches that.": "No hay nada que case con eso.",
  /* "Todo" y no "Todas": la clave "All" ya existe más abajo con el femenino de
     las plataformas, y aquí lo que se agrupa son objetos. Una clave propia
     cuesta menos que una concordancia que falla en una de las dos pantallas. */
  "Everything": "Todo",
  "Grid": "Cuadrícula",
  "List": "Lista",
  "no image": "sin imagen",
  "locked": "bloqueado",
  "price not confirmed yet": "precio sin confirmar",
  "Value over time": "Valor con el tiempo",
  /* Con el conmutador en neto, el rótulo de la gráfica avisa de que ella se
     queda en bruto: la foto diaria solo guarda un total y la comisión tiene un
     mínimo por objeto, así que el pasado no se puede netear. */
  "Value over time · gross": "Valor con el tiempo · bruto",
  /* Desde 0092 la curva va hacia atrás más allá de la primera foto, y ese tramo
     se reconstruye con el libro. Se rotula «aproximada» entera —una sola línea,
     un solo aviso— porque dos tramos con dos precisiones obligan a mirar dónde
     empieza cuál antes de entender el dibujo. */
  "Value over time · approximate": "Valor con el tiempo · aproximado",
  "Value over time · approximate · gross": "Valor con el tiempo · aproximado · bruto",
  "Before the first daily photo the line is rebuilt from your ledger: what came out of a case, a drop or a trade isn't in it, so it counts as if you'd always had it. The further back, the rougher.":
    "Antes de la primera foto diaria la línea se reconstruye con tu libro: lo que salió de una caja, de un drop o de un intercambio no está en él, así que cuenta como si lo hubieras tenido siempre. Cuanto más atrás, más gruesa la aproximación.",
  /* Las tres ventanas de la curva. «All time» y no «All»: esa clave ya está
     cogida por el filtro de las bibliotecas, donde vale «Todas». */
  "3 months": "3 meses",
  "1 year": "1 año",
  "All time": "Todo",
  "Time range": "Tramo de tiempo", // aria-label del grupo de los tres botones
  /* El histórico entero se sube en unas cincuenta y seis llamadas: sin contarlas,
     el botón gira siete minutos y parece colgado. */
  "Uploading…": "Subiendo…",
  "Uploading… {done} of {total}": "Subiendo… {done} de {total}",
  "No graph yet: the price history is what draws it, and it comes from the collector's second button.":
    "Todavía no hay gráfica: la dibuja el histórico de precios, y ese sale del segundo botón del recolector.",
  /* La ficha de un objeto (0092). */
  "See its price since you bought it": "Ver su precio desde que lo compraste",
  /* El enlace al mercado, dentro de la ficha. Dos palabras: comparte fila con
     el nombre del objeto y la equis, y «Ver en el mercado de Steam» la parte. */
  "On Steam": "En Steam",
  "{n} in your inventory": "{n} en tu inventario",
  /* "Worth" ya está arriba, con la tabla del inventario: es la misma palabra y
     el mismo significado —lo que vale uno—, así que aquí solo hace falta la
     variante en neto. */
  "Worth · net": "Vale · neto",
  "You paid": "Pagaste",
  "Difference": "Diferencia",
  "Price of {item} from {from} to {to}": "Precio de {item} del {from} al {to}",
  "Bought {n} at {price} on {day}": "Compraste {n} a {price} el {day}",
  "No price history for this one yet. It comes from the collector's second button, and Steam only hands it to your own browser.":
    "Este todavía no tiene histórico. Sale del segundo botón del recolector, y Steam solo se lo da a tu propio navegador.",
  "The line starts the day you first bought it. {n} candles, gross prices — what the buyer pays.":
    "La línea empieza el día que lo compraste por primera vez. {n} velas, precios en bruto — lo que paga el comprador.",
  "No purchase on record — it came out of a case, a drop or a trade — so the whole history is drawn. {n} candles, gross prices.":
    "No consta ninguna compra —salió de una caja, de un drop o de un intercambio— así que se dibuja el histórico entero. {n} velas, precios en bruto.",
  "The daily photo only stores a total, so there's no way to take the per-item cut off the past.":
    "La foto diaria solo guarda un total, así que no hay forma de descontarle al pasado la comisión de cada objeto.",
  "Out of your own pocket": "De tu bolsillo",
  "Spent on games": "Gastado en juegos",
  "Made trading": "Sacado con el mercado",
  "Unrealised, on what you still hold": "Sin realizar, en lo que aún tienes",
  /* La misma cifra, en la baldosa estrecha del 2×2: ahí «Sin realizar, en lo
     que aún tienes» se parte en tres líneas y estira la tarjeta, que es
     justamente lo que la fila del total y la gráfica no puede permitirse. El
     matiz de «en lo que aún tienes» lo dice la frase de debajo. */
  "Unrealised": "Sin realizar",
  /* Bruto es lo que paga el comprador; neto, lo que te queda después de las dos
     comisiones de Steam. Dos palabras y no dos frases porque van en dos
     pastillas de 26px, y en español son las que usa cualquiera que haya
     vendido algo. */
  "Gross": "Bruto",
  "Net": "Neto",
  "Net takes off Steam's 15% cut — what actually lands in your wallet.":
    "El neto descuenta la comisión del 15 % de Steam: lo que te llega de verdad a la cartera.",
  "{items} items · {distinct} different · about {quick} if you sold it all today":
    "{items} objetos · {distinct} distintos · unos {quick} si lo vendieras todo hoy",
  "One item had no price on {day}": "Un objeto no tenía precio el {day}",
  "one item": "un objeto",
  "one market row": "una fila de mercado",
  "one price point": "un punto de precio",
  "One row came out dated before Steam's market existed — the year could not be worked out. Run the collector again; if it stays, tell me.":
    "Una fila ha salido fechada antes de que existiera el mercado de Steam: el año no se ha podido reconstruir. Vuelve a pasar el recolector; si sigue, avísame.",
  "{n} rows came out dated before Steam's market existed — the year could not be worked out. Run the collector again; if it stays, tell me.":
    "{n} filas han salido fechadas antes de que existiera el mercado de Steam: el año no se ha podido reconstruir. Vuelve a pasar el recolector; si sigue, avísame.",
  "One row had a date Steam wrote in a way we couldn't read, and was left out rather than dated wrong.":
    "Una fila traía una fecha que Steam escribió de una forma que no supimos leer, y se ha quedado fuera en vez de fecharse mal.",
  "{n} items had no price on {day}": "{n} objetos no tenían precio el {day}",
  "Inventory value from {from} to {to}": "Valor del inventario del {from} al {to}",
  "{n} of what you've spent on games didn't come from your pocket — the market paid for it.":
    "{n} de lo que has gastado en juegos no salió de tu bolsillo — lo puso el mercado.",
  "Unrealised covers the {covered} items you actually bought. The other {uncovered} came out of cases or trades and never cost you anything, so there's no gain to compute.":
    "Lo sin realizar es de los {covered} objetos que compraste. Los otros {uncovered} salieron de cajas o de intercambios y no te costaron nada, así que no hay ganancia que calcular.",
  "What your CS2 and Steam items are worth, what you paid, and what the market has given back.":
    "Lo que valen tus objetos de CS2 y de Steam, lo que pagaste, y lo que el mercado te ha devuelto.",
  "Steam blocks servers from reading inventories — that's why the sites that do this work so badly — and your purchase history needs your own session. So the reading happens in your browser, and Reel keeps the result. Nothing of your Steam session ever leaves your machine.":
    "Steam no deja que un servidor lea inventarios —por eso funcionan tan mal las webs que hacen esto— y tu historial de compras necesita tu propia sesión. Así que la lectura ocurre en tu navegador y Reel se queda el resultado. Nada de tu sesión de Steam sale de tu máquina.",
  "Open steamcommunity.com/market in another tab, signed in.":
    "Abre steamcommunity.com/market en otra pestaña, con tu sesión.",
  "Then do the same on store.steampowered.com/account/history — the wallet lives there, on the other side of a wall the first tab can't reach, and that's where \"out of your own pocket\" and \"spent on games\" come from.":
    "Repite lo mismo en store.steampowered.com/account/history — la cartera vive ahí, al otro lado de un muro que la primera pestaña no puede cruzar, y de ahí salen «de tu bolsillo» y «gastado en juegos».",
  "Come back here and upload the files.": "Vuelve aquí y sube los ficheros.",
  "Open the browser console there (⌥⌘J on Chrome for Mac) and paste this.":
    "Abre ahí la consola del navegador (⌥⌘J en Chrome para Mac) y pega esto.",
  "Wait — it asks Steam for one item at a time on purpose — then press its buttons to save the files.":
    "Espera —pregunta a Steam objeto por objeto a propósito— y pulsa sus botones para guardar los ficheros.",
  "Copy the collector": "Copiar el recolector",
  "Show the collector": "Ver el recolector",
  "Hide the collector": "Ocultar el recolector",
  "Upload the file": "Subir el fichero",
  "Upload a new dump": "Subir un volcado nuevo",
  "Fetch the {n} missing prices": "Traer los {n} precios que faltan",
  "Fetched {n}. {left} to go — press again.":
    "Traídos {n}. Quedan {left} — vuelve a pulsar.",
  "Fetched {n}. Everything has a price now.":
    "Traídos {n}. Ya tienen precio todos.",
  "Your items as of {when}. Prices refresh on their own every day.":
    "Tus objetos a {when}. Los precios se refrescan solos a diario.",
  "Prices refresh on their own every day.": "Los precios se refrescan solos a diario.",
  "Uploaded: {what}.": "Subido: {what}.",
  "{n} items": "{n} objetos",
  "{n} market rows": "{n} filas de mercado",
  "{n} price points": "{n} puntos de precio",
  "{n} rows had a date Steam wrote in a way we couldn't read, and were left out rather than dated wrong.":
    "{n} filas traían una fecha que Steam escribió de una forma que no supimos leer, y se han quedado fuera en vez de fecharse mal.",
  "Steam account": "Cuenta de Steam",
  "Connect Steam": "Conectar Steam",
  "Connected": "Conectada",
  "Disconnect": "Desconectar",
  "Sync again": "Volver a sincronizar",
  "Look at my Steam library": "Mirar mi biblioteca de Steam",
  "Connect your Steam account to bring in the hours you've already played. Reel only reads your games list — it never posts anything.":
    "Conecta tu cuenta de Steam para traerte las horas que ya has jugado. Reel solo lee tu lista de juegos — no publica nada.",
  "Your Steam profile's game details have to be public, or Steam sends back an empty list.":
    "Los detalles de juego de tu perfil de Steam tienen que ser públicos, o Steam devuelve una lista vacía.",
  "Steam account connected.": "Cuenta de Steam conectada.",
  "You cancelled the Steam sign-in.": "Cancelaste la identificación en Steam.",
  "That sign-in attempt expired. Try again.": "Ese intento caducó. Vuelve a probar.",
  "That Steam account is already connected to another Reel account.":
    "Esa cuenta de Steam ya está conectada a otra cuenta de Reel.",
  "Steam couldn't confirm that sign-in. Try again.":
    "Steam no ha podido confirmar esa identificación. Vuelve a probar.",
  "Couldn't save the Steam account. Try again.":
    "No se ha podido guardar la cuenta de Steam. Vuelve a probar.",
  "That sign-in link was started from another account, so nothing was linked.":
    "Ese enlace lo empezó otra cuenta, así que no se ha enlazado nada.",
  "Asking Steam for your games…": "Pidiéndole a Steam tus juegos…",
  "Steam sent back an empty list": "Steam ha devuelto una lista vacía",
  "That's what a private profile looks like — Steam answers with no games and no error. In Steam: Profile → Edit profile → Privacy Settings, and set \"Game details\" to Public. Then sync again.":
    "Así es como se ve un perfil privado: Steam contesta sin juegos y sin error. En Steam: Perfil → Editar perfil → Configuración de privacidad, y pon «Detalles del juego» en Público. Luego vuelve a sincronizar.",
  "Couldn't read your Steam library": "No se ha podido leer tu biblioteca de Steam",
  "Steam didn't answer. Try again in a moment.": "Steam no ha contestado. Prueba dentro de un rato.",
  "What's coming in": "Qué va a entrar",
  "{n} of {total} selected": "{n} de {total} marcados",
  "Only what I follow": "Solo lo que sigo",
  "None": "Nada",
  // "In your library" ya está traducida más abajo (la ficha la usa para el
  // botón de añadir): una clave, una traducción.
  "use Steam's": "usar la de Steam",
  "you: {yours} · Steam: {theirs}": "tú: {yours} · Steam: {theirs}",
  "{n} games have hours you typed yourself. They're kept as they are unless you tick \"use Steam's\".":
    "{n} juegos tienen horas escritas por ti. Se quedan como están salvo que marques «usar la de Steam».",
  "Import {n} games": "Importar {n} juegos",
  /* La pantalla de confirmar de 0078: montones, tandas y lo que se dice de cada
     juego. "Finished it" es su propia clave y no "Finished" porque esa dice
     "Terminadas" — la de las series. */
  "Piles": "Montones",
  "Every game": "Todos",
  "Already in Reel": "Ya en Reel",
  "Not in Reel": "Todavía no en Reel",
  "More than 10 hours": "Con más de 10 h",
  "Never opened": "Sin tocar nunca",
  "Hours in conflict": "Horas en conflicto",
  "Decided so far": "Ya decidido",
  "{n} ticked": "{n} marcados",
  "{n} with a state": "{n} con estado",
  "{n} with a rating": "{n} con nota",
  "To the {n} ticked in this pile:": "A los {n} marcados de este montón:",
  "and a rating": "y nota",
  "Apply to the ticked ones": "Aplicar a los marcados",
  "Finished it": "Terminado",
  "Import {name}": "Importar {name}",
  "in Reel": "en Reel",
  "your rating": "tu nota",
  "what Reel already has": "lo que Reel ya tenía apuntado",
  "matches {name}": "casa con {name}",
  "you already follow this one as {year}": "ya sigues este juego con la ficha de {year}",
  "another edition": "otra edición",
  ", and you play it on {platform}": ", y lo juegas en {platform}",
  "Check the edition before importing it again.":
    "Mira la edición antes de importarlo otra vez.",
  /* El estado de UN juego, en la ficha de la pantalla de confirmar. Claves
     propias por lo mismo que "Finished it": los cubos de la pestaña Juegos van
     en plural, y "en Reel · Terminadas" habla de un juego en femenino plural. */
  "not out yet": "aún no ha salido",
  "on your backlog": "pendiente",
  "you're playing it": "jugándolo",
  "no ending": "sin final",
  "you finished it": "terminado",
  "you dropped it": "abandonado",
  "yours, untouched": "tuyo, sin tocar",
  "last played {date}": "última partida {date}",
  "never opened": "sin tocar nunca",
  "use Steam's {hours}": "usar las {hours} de Steam",
  "you typed {hours}": "tú escribiste {hours}",
  "saved as finished on {date}, your last session": "se guardará como terminado el {date}, tu última partida",
  "Steam has no last session for this one, so it'll be saved with today's date":
    "Steam no sabe cuándo lo jugaste por última vez, así que se guardará con la fecha de hoy",
  "What you import is dated with your last session on Steam, not with today.":
    "Lo que importes queda fechado con tu última partida en Steam, no con hoy.",
  "dated {date}, your last session": "queda fechado el {date}, tu última partida",
  "Anything without a state comes in as yours, undecided.":
    "Lo que no lleve estado entra como tuyo y sin decidir.",
  "Marked finished": "Marcados terminados",
  "Given a rating": "Con nota",
  "Anything you didn't give a state to arrives marked as owned and undecided: Steam's hours are lifetime totals and say nothing about what you're playing now.":
    "Lo que no marcaste con un estado entra como «lo tengo» y sin decidir: las horas de Steam son de por vida y no dicen nada sobre lo que estás jugando ahora.",
  "What you marked as finished is dated with your last session on Steam, not with today.":
    "Lo que marcaste como terminado lleva la fecha de tu última partida en Steam, no la de hoy.",
  "Looking up {n} games IGDB didn't have yet…": "Buscando {n} juegos que IGDB aún no tenía…",
  "Added or updated": "Añadidos o actualizados",
  "Conflicts kept as yours": "Conflictos que se quedan como tuyos",
  "Imported games arrive marked as owned, with no play state: Steam's hours are lifetime totals and say nothing about what you're playing now.":
    "Lo importado entra marcado como «lo tengo» y sin estado: las horas de Steam son de por vida y no dicen nada sobre lo que estás jugando ahora.",
  "Your Steam library came back empty, and the profile is public — so there's nothing to import.":
    "Tu biblioteca de Steam ha vuelto vacía, y el perfil es público — así que no hay nada que importar.",
  /* Nintendo (0104). El vocabulario lo pone la consola, no nosotros: lo que
     Nintendo llama "registro de juego" y "Todos los jugadores" hay que
     llamarlo igual, o la instrucción de arreglar la privacidad manda a alguien
     a buscar un ajuste que en su Switch se llama de otra manera. */
  "Nintendo Switch": "Nintendo Switch",
  "from Nintendo": "de Nintendo",
  "Friend code": "Código de amigo",
  "Connect": "Conectar",
  "Type your Switch friend code and Reel will bring in the games you've played and the hours on each. There's nothing to sign in to.":
    "Escribe el código de amigo de tu Switch y Reel se traerá los juegos que has jugado y las horas de cada uno. No hay que identificarse en ningún sitio.",
  "On your Switch, your play activity has to be visible to \"All Players\" — otherwise Nintendo won't show your record to anyone but you.":
    "En tu Switch, el registro de juego tiene que estar visible para «Todos los jugadores» — si no, Nintendo no se lo enseña a nadie más que a ti.",
  "That's not a friend code. It's twelve digits, like SW-1234-5678-9012.":
    "Eso no es un código de amigo. Son doce dígitos, como SW-1234-5678-9012.",
  "Nintendo doesn't know that friend code. Check the digits on your Switch.":
    "Nintendo no conoce ese código de amigo. Comprueba los dígitos en tu Switch.",
  "That Nintendo account is already connected to another Reel account.":
    "Esa cuenta de Nintendo ya está conectada a otra cuenta de Reel.",
  "Couldn't save it. Try again in a moment.": "No se ha podido guardar. Prueba dentro de un rato.",
  "Update my hours": "Actualizar mis horas",
  "Look at my play record": "Mirar mi registro de juego",
  "Look again": "Volver a mirar",
  "{n} games updated": "{n} juegos actualizados",
  "Nothing new — your hours were already up to date.":
    "Nada nuevo: tus horas ya estaban al día.",
  "Asking Nintendo for your play record…": "Pidiéndole a Nintendo tu registro de juego…",
  "Nintendo won't show your play record": "Nintendo no enseña tu registro de juego",
  "On your Switch: System Settings → User → your account → Play Activity Settings, and set it to \"All Players\". Then look again.":
    "En tu Switch: Configuración de la consola → Usuario → tu cuenta → Ajustes del registro de juego, y ponlo en «Todos los jugadores». Luego vuelve a mirar.",
  "Couldn't read your play record": "No se ha podido leer tu registro de juego",
  "Nintendo didn't answer. Try again in a moment.":
    "Nintendo no ha contestado. Prueba dentro de un rato.",
  "Your play record came back empty. Nintendo only lists what you've played recently — play something and look again.":
    "Tu registro de juego ha vuelto vacío. Nintendo solo lista lo que has jugado hace poco — juega a algo y vuelve a mirar.",
  "Select all": "Marcar todos",
  "Select none": "Desmarcar todos",
  "Import {n}": "Importar {n}",
  "new to your library": "nuevo en tu biblioteca",
  "we'll look this one up": "este habrá que buscarlo",
  "use Nintendo's {hours}": "usar las {hours} de Nintendo",
  "Adding the rest…": "Añadiendo el resto…",
  "Imported": "Importado",
  "{n} games in your library": "{n} juegos en tu biblioteca",
  "{n} rated": "{n} con nota",
  "No games yet — hit {key} and add one.": "Aún no hay juegos — pulsa {key} y añade uno.",
  "Movie details": "Ficha de la película",
  "Director": "Dirección",
  "Directors": "Dirección",
  "Writers": "Guion",
  "This film": "Esta película",
  "No movies yet — hit {key} and add one.": "Aún no hay películas — pulsa {key} y añade una.",
  // Portada de cine
  "Movie night pick": "La de esta noche",
  "Your watchlist": "Tu lista",
  "New to stream": "Nuevo en streaming",
  "In theatres soon": "Pronto en cines",
  // Explorar de cine: los tres carriles nuevos y el ajuste de plataformas.
  // "New on your services" es la variante del primero cuando has marcado
  // plataformas — dos cadenas y no una interpolada, porque el título cambia de
  // sujeto ("lo que hay" contra "lo que hay para ti"), no de dato.
  "New on your services": "Nuevo en tus plataformas",
  "Coming to cinemas": "Próximamente en cines",
  "Best rated by your friends": "Lo mejor valorado por tus amigos",
  "Your services": "Tus plataformas",
  // Lo que dice el desplegable de Tus plataformas cuando no hay ninguna
  // marcada. "Todas" y no "Ninguna", porque sin marcar nada el carril enseña
  // todo lo que entra en tu país: el ajuste estrecha, no enciende.
  "All platforms": "Todas las plataformas",
  "Narrows \"New to stream\" in Movies to the platforms you pay for. Leave it empty to see everything new in your country.":
    "Ajusta \"Nuevo en streaming\" de Películas a las plataformas que pagas. Déjalo vacío para ver todo lo que llega a tu país.",
  "Nothing new on your services.": "Nada nuevo en tus plataformas.",
  "No dated releases yet.": "Aún no hay estrenos con fecha.",
  "Nothing pending — hit {key} and add a movie.": "Nada pendiente — pulsa {key} y añade una película.",
  // Estrenos
  "Releases": "Estrenos",
  "My releases": "Mis estrenos",
  "In theatres": "En cines",
  /* Ya existe "Announced" con otro sentido: en la ficha califica UNA película
     sin fecha ("Anunciada"), y aquí nombra una lista. Misma palabra inglesa,
     dos significados y dos géneros gramaticales, así que dos claves — la regla
     que los verbos del muro ya siguen unas líneas más abajo. */
  "tab: Announced": "Anunciadas",
  "Streaming": "Streaming",
  "Release": "Estreno",
  "Mark {name} watched": "Marcar {name} como vista",
  "No dated releases in the movies you follow.": "Ninguna de tus películas tiene fecha.",
  "That's the start of your releases.": "Aquí empiezan tus estrenos.",
  "Nothing of yours in theatres right now.": "Ninguna de las tuyas está en cines ahora mismo.",
  "Nothing announced in the movies you follow.": "Ninguna de tus películas está por estrenar.",
  // Explorar cine
  "Popular": "Populares",
  "No movies match these filters.": "Ninguna película encaja con estos filtros.",
  "Filters search the whole catalogue, not just what's in theatres.":
    "Los filtros buscan en todo el catálogo, no solo en cartelera.",
  // Lo compartido: el glifo del medio y las cifras del perfil
  "Filmography": "Filmografía",
  "Movie": "Película",
  "TV series": "Serie",
  "Movies watched": "Películas vistas",
  "Movies in your list": "Películas en tu lista",
  // Avisos de estreno de cine (0072)
  "In theatres today": "Hoy en cines",
  "Streaming today": "Hoy en streaming",
  "A movie": "Una película",
  "{movie} is in theatres": "{movie} ya está en cines",
  "{movie} is out to stream": "{movie} ya se puede ver en casa",
  "Movie releases": "Estrenos de cine",
  "When a movie on your list reaches cinemas or streaming":
    "Cuando una película de tu lista llega al cine o a streaming",
  "watched {name}": "vio {name}",
  "self: watched {name}": "viste {name}",

  // ---- Settings sheet ----
  "Theme": "Tema",
  "System": "Sistema",
  "Dark": "Oscuro",
  "OLED black": "Negro OLED",
  "Light": "Claro",
  "Language": "Idioma",
  "English": "English",
  "Español": "Español",
  "Country": "País",
  "Sets where you can stream each show, and the timezone airing times are shown in.":
    "Determina dónde puedes ver cada serie y la zona horaria de las horas de emisión.",
  "Available on {providers}": "Disponible en {providers}",
  "New episodes": "Nuevos episodios",
  "Only shows you're watching or waiting for": "Solo las series que ves o que esperas",
  "Friend requests": "Solicitudes de amistad",
  "When someone adds you": "Cuando alguien te añade",
  "Imports": "Importaciones",
  "When a TV Time import finishes": "Cuando termina una importación de TV Time",
  "App": "App",
  "Email": "Email",
  "Your data": "Tus datos",
  "Import from TV Time": "Importar de TV Time",
  "Export my data": "Exportar mis datos",

  // ---- Tonight ----
  "Working out what's next…": "Calculando qué toca ver…",
  "Up next for you": "Siguiente para ti",
  "New today": "Nuevo hoy",
  "Aired yesterday": "Emitido ayer",
  "Continue watching": "Seguir viendo",
  "Pick up where you left off": "Retoma donde lo dejaste",
  "Fresh episodes": "Episodios recientes",
  "Just aired from shows you follow": "Recién emitidos de series que sigues",
  "Nothing new in the last 5 days.": "Nada nuevo en los últimos 5 días.",
  "Premieres soon": "Próximos estrenos",
  "Dated within the next 60 days": "Con fecha en los próximos 60 días",
  "No dated premieres yet.": "Aún no hay estrenos con fecha.",
  "% done": "% visto",
  "min": "min", // same abbreviation in es — routed through t() so the hero meta has no raw string
  "Aired {days} days ago": "Emitido hace {days} días",
  "Nothing in progress — add a show with {key} and mark where you are.":
    "Nada en marcha — añade una serie con {key} y marca por dónde vas.",

  // ---- Shows ----
  "Watching": "Viendo",
  "Caught up": "Al día",
  "Not started": "Sin empezar",
  "Upcoming": "Próximas",
  "Finished": "Terminadas",
  "Stopped": "Abandonadas",
  "All": "Todas",
  "Sort": "Ordenar", // aria-label on the phone dropdown that replaces the sort strip
  "Last released": "Último emitido",
  "A–Z": "A–Z",
  "Top rated": "Mejor nota",
  /* ---- El strip de orden de Juegos, en una palabra (0102) ----
     Siete etiquetas cortas porque la fila de Juegos no cabía (y luego la de
     Series, ver abajo): «Date added», «Most played» y «Best on Steam» pedían 1.402 px de
     los 1.224 que da la columna. Las largas siguen vivas arriba porque Cine las
     usa tal cual.

     "Añadido" y "Puntuado" van prefijadas: "Added" y "Rated" a secas ya están
     en el diccionario en femenino —son de series y películas— y un juego no es
     «Añadida». Es el mismo apaño de "games: Finished", con su entrada en EN
     para que el prefijo no se cuele a la pantalla. */
  "games: Added": "Añadido",
  "Hours": "Horas",
  "Released": "Estreno",
  /* "Nota" a secas es la de IGDB, la que la ficha enseña como nota del juego.
     La de al lado dice "Steam" y no necesita traducción. */
  "Rating": "Nota",
  "games: Rated": "Puntuado",
  /* ---- El strip de orden de Series, en una palabra (como el de Juegos) ----
     "Watched" ya existe («Visto», en el bloque del historial), y "Rating" y
     "A–Z" están arriba. "Puntuada"
     va prefijada por lo mismo que "games: Rated": "Rated" a secas es
     «Puntuadas», la cifra del perfil. */
  "Aired": "Emitido",
  "shows: Rated": "Puntuada",
  /* El orden por la fecha de TU nota. Esta etiqueta larga queda solo para Cine;
     Juegos y Series usan "games: Rated" y "shows: Rated". La flecha (↓ más
     reciente primero, ↑ al revés) la pone la página fuera de la cadena: es
     estado, no idioma. */
  "Last rated": "Última puntuada",
  "Loading your shows…": "Cargando tus series…",
  "shows in your library.": "series en tu biblioteca.",
  "Watched everything that's aired — just waiting on the next season.":
    "Has visto todo lo emitido — solo queda esperar la próxima temporada.",
  "Next episode": "Próximo episodio",
  "Stopped watching": "Abandonada",
  // {key} is the ⌘K chip: it stays a <kbd>, so the sentence travels whole and
  // the component splits on the placeholder to slot the element back in.
  "Nothing here yet — hit {key} and add a show.": "Aún no hay nada — pulsa {key} y añade una serie.",
  "Nothing in {filter} right now.": "Nada en {filter} ahora mismo.",

  // ---- Detail sheet ----
  "Seasons": "Temporadas",
  "Your rating": "Tu nota",
  "Friend ratings": "Notas de amigos",
  "Cast": "Reparto",
  "Original title": "Título original",
  "Premieres ": "Estreno ",
  "Announced": "Anunciada",
  "Stop watching": "Dejar de ver",
  "Stop": "Parar",
  "All watched": "Todo visto",
  "Resume": "Reanudar",
  "Ignore": "Ignorar",
  "Un-ignore": "Restaurar",
  "Ignore — hide from suggestions": "Ignorar — ocultar de las sugerencias",
  "Un-ignore — show in suggestions again": "Restaurar — volver a sugerirla",
  "Restore to suggestions": "Restaurar a las sugerencias",
  "Marking…": "Marcando…",
  "No episodes available yet.": "Aún no hay episodios disponibles.",
  "Mark earlier episodes as seen?": "¿Marcar los episodios anteriores como vistos?",
  "Only this one": "Solo este",
  "Mark all": "Marcar los",
  "Mark the whole show watched?": "¿Marcar toda la serie como vista?",
  "This marks the one aired episode you haven't seen of {name}.": "Marca el único episodio emitido de {name} que no has visto.",
  "This marks all {count} aired episodes you haven't seen of {name}.": "Marca los {count} episodios emitidos de {name} que no has visto.",
  "Mark {count}": "Marcar los {count}",
  "Cancel": "Cancelar",
  "TBA": "Por anunciar",
  "Loading episodes": "Cargando episodios",
  // Episode sub-sheet + season rating graph (IMDb).
  "Episode ratings": "Notas por episodio",
  "Season average (IMDb)": "Media de la temporada (IMDb)",
  "IMDb episode ratings for this season": "Notas de IMDb de los episodios de esta temporada",
  "IMDb episode ratings for this season, averaging {avg}":
    "Notas de IMDb de los episodios de esta temporada, con media {avg}",
  "E{ep} · {rating}": "E{ep} · {rating}",
  "No synopsis yet.": "Aún no hay sinopsis.",
  /* El visor a tamaño completo (ui/Lightbox). "Next" ya está más arriba —lo
     dice el carrusel— y "Previous" no, porque hasta ahora nada iba hacia atrás. */
  "Previous": "Anterior",
  "View cover": "Ver la carátula",
  "Screenshot {n}": "Captura {n}",
  "{n} of {total}": "{n} de {total}",

  /* ---- La ficha de un episodio (0088) ---- */
  "Directing and writing": "Dirección y guion",
  /* El puesto que llega dentro de `episodes.crew`. "Director" ya está más
     abajo (la ficha de cine lo dice), pero esa usa "Writers" en plural y aquí
     el puesto viene de TMDB en singular. */
  "Writer": "Guion",
  "My rating": "Mi nota",
  "Continue with": "Continuar por",
  "Episode details": "Ver la ficha del episodio",
  "Whole show": "Toda la serie",
  "Season {n}": "Temporada {n}",
  "Mark the whole show watched": "Marcar toda la serie vista",
  "{votes} votes": "{votes} votos",
  "Guest stars": "Invitados",
  "Unwatch": "Desmarcar",
  "Not watched": "Sin ver",
  "Aired {date}": "Se emitió el {date}",
  "Watched on {date}": "Visto el {date}",
  "Premieres on {date}": "Se estrena el {date}",
  "No still yet": "Sin fotograma todavía",
  /* De dónde salió la marca de visto. 'app' no se dice: marcarlo tú es lo
     normal y no necesita explicación; lo que sí explica algo es que la marca
     venga de una importación, porque es lo que justifica una fecha vieja. */
  "imported from TV Time": "importado de TV Time",
  "from the initial import": "de la importación inicial",
  "Cast and crew arrive when the episode airs.": "El reparto y la dirección llegan cuando el episodio se emite.",
  "We'll tell you on premiere day": "Te avisaremos el día del estreno",
  "you follow the show and you're up to date": "sigues la serie y estás al día",
  "Runtime to be confirmed": "Duración por confirmar",
  "View on IMDb": "Ver en IMDb",
  /* episode_type de TMDB. 'standard' no se enseña: es el caso de casi todos y
     poner "estándar" en una ficha no dice nada de ese episodio. Las tres
     palabras que sí se usan ya están en el diccionario, más abajo — el
     calendario las dice desde antes. */
  "Episode {n}": "Episodio {n}",
  "Episode S{season} · E{episode}": "Episodio T{season} · E{episode}",
  "{votes} votes on IMDb": "{votes} votos en IMDb",
  "Earlier seasons": "Temporadas anteriores",
  "Later seasons": "Temporadas siguientes",
  "Earlier cast": "Reparto anterior",
  "More cast": "Más reparto",
  "Show details": "Detalles de la serie",
  "{name} details": "Detalles de {name}",
  "Resume — back in Tonight & calendar": "Reanudar — vuelve a Esta noche y al calendario",
  "Stop watching — keeps history, hides from Tonight":
    "Dejar de ver — conserva el historial y la oculta de Esta noche",
  // Singular gets its own sentence: "los 1 episodios" is broken Spanish, and
  // the English it mirrored ("all 1 aired episodes") was never right either.
  "Mark the last aired episode as seen — for shows you've already watched":
    "Marcar el último episodio emitido como visto — para series que ya has visto",
  "Mark all {count} aired episodes as seen — for shows you've already watched":
    "Marcar los {count} episodios emitidos como vistos — para series que ya has visto",
  "Open {name}'s profile": "Abrir el perfil de {name}",
  // Two whole sentences rather than a shared stem plus "episode"/"episodes":
  // a language whose plural reshapes the clause can't be served by a swapped noun.
  "You still have {count} unwatched episode up to S{season} · E{episode}. Mark them all as seen?":
    "Aún tienes {count} episodio sin ver hasta S{season} · E{episode}. ¿Marcarlos todos como vistos?",
  "You still have {count} unwatched episodes up to S{season} · E{episode}. Mark them all as seen?":
    "Aún tienes {count} episodios sin ver hasta S{season} · E{episode}. ¿Marcarlos todos como vistos?",

  // ---- Calendar ----
  "Series premiere": "Estreno de la serie",
  "Season premiere": "Estreno de temporada",
  "Season finale": "Final de temporada",
  /* Dos formas y quien llama coge la suya, como en "heat: {n} episode(s)". Una
     sola cadena imprimía "1 días" y "1 days" en la cuenta atrás de un estreno de
     mañana, en el calendario, en los lanzamientos de juegos y en el tiempo
     total del perfil — cinco sitios diciendo lo mismo mal.

     No hay helper de plural y no lo hay a propósito: con dos idiomas cuyo
     plural funciona igual, un `Intl.PluralRules` sería maquinaria para una
     regla de dos casos. El día que entre un idioma con más formas, el helper
     entra con él. */
  "day": "día",
  "days": "días",
  "Watched": "Visto",
  "Loading more…": "Cargando más…",
  "That's the start of your history.": "Aquí empieza tu historial.",
  "My shows": "Mis series",
  "Returning": "Regresan",
  "New & announced": "Nuevas y anunciadas",
  "Today": "Hoy",
  "Yesterday": "Ayer",
  "Tomorrow": "Mañana",
  "Returning series": "Series que regresan",
  "Loading earlier episodes…": "Cargando episodios anteriores…",
  "Later": "Más adelante",
  "Season": "Temporada",
  "No dated episodes from the shows you follow in this window.":
    "No hay episodios con fecha de las series que sigues en esta ventana.",
  "Marked {count} episode as seen": "{count} episodio marcado como visto",
  "Marked {count} episodes as seen": "{count} episodios marcados como vistos",
  "This month": "Este mes",
  "Announced · no date yet": "Anunciadas · sin fecha",
  // Whole sentences, not "Nothing " + a verb: es puts the adjective after the
  // noun it qualifies, so the two halves can't be assembled in English order.
  "Nothing returning from the shows you follow right now.":
    "Nada que regrese de las series que sigues ahora mismo.",
  "Nothing new from the shows you follow right now.":
    "Nada nuevo de las series que sigues ahora mismo.",

  // ---- History ----
  "Everything you've watched, newest first.": "Todo lo que has visto, lo más reciente primero.",
  "Nothing watched yet.": "Aún no has visto nada.",
  "Nothing watched yet. Episodes you mark as watched show up here.":
    "Aún no has visto nada. Los episodios que marques como vistos aparecen aquí.",

  // ---- You ----
  "in your library": "en tu biblioteca",
  /* Con la cifra dentro, para los accesos del perfil: son cuatro tarjetas y el
     número es lo que las distingue de un vistazo. */
  "{n} in your library": "{n} en tu biblioteca",
  "Everything you've watched": "Todo lo que has visto",
  "Episodes watched": "Episodios vistos",
  "Time spent": "Tiempo total",
  "Shows followed": "Series seguidas",
  "Coming soon": "Próximamente",
  "Avg. rating": "Nota media",
  "Taste profile": "Perfil de gustos",
  "Watch activity": "Actividad de visionado",
  "Their watch activity": "Su actividad de visionado",
  // Heatmap cell tooltip — the whole line, so the count and the date can swap.
  "{count} episode · {date}": "{count} episodio · {date}",
  "{count} episodes · {date}": "{count} episodios · {date}",
  "Less": "Menos",
  "More": "Más",
  "Your ratings": "Tus notas",
  "shows scored": "series puntuadas",
  "Newest": "Recientes",
  "Oldest": "Antiguas",
  "Best rated": "Mejor nota",
  "Worst rated": "Peor nota",
  "No ratings yet — open a show and tap the stars.": "Aún no hay notas — abre una serie y toca las estrellas.",
  /* Las notas de un medio: su pantalla (features/you/RatingsPage) y la tarjeta
     del perfil que lleva a ella. Tres frases por cosa y no una con el nombre del
     medio interpolado — en español el género arrastra: son "puntuadas" las
     series y las películas, y "puntuados" los juegos. La tabla que las reparte
     está en domain/ratingsList.

     "Your show ratings" no está en esta lista: ya la tiene la sección de
     Exportar, con esta misma traducción, y el diccionario es plano — repetirla
     aquí no compila, y son dos entradas que un día dirían cosas distintas. */
  "Your movie ratings": "Tus notas de cine",
  "Your game ratings": "Tus notas de juegos",
  /* El nombre del medio no se repite en castellano: al lado ya está, en el
     rótulo de la tarjeta ("Cine") y en el título de la pantalla ("Tus notas de
     cine"). Con él dentro —"44 películas puntuadas · media 6,9"— el renglón se
     parte en tres líneas dentro de una tarjeta de 220 px y la fila queda más
     alta que la de las bibliotecas, que dice "1 en tu biblioteca". Lo que sí
     hace falta son las cuatro formas: el género lo pone el medio (puntuadas las
     series y las películas, puntuados los juegos) y el número, el singular. */
  "{n} show rated · avg {avg}": "{n} puntuada · media {avg}",
  "{n} shows rated · avg {avg}": "{n} puntuadas · media {avg}",
  "{n} movie rated · avg {avg}": "{n} puntuada · media {avg}",
  "{n} movies rated · avg {avg}": "{n} puntuadas · media {avg}",
  "{n} game rated · avg {avg}": "{n} puntuado · media {avg}",
  "{n} games rated · avg {avg}": "{n} puntuados · media {avg}",
  "No show ratings yet — open a show and tap the stars.":
    "Aún no has puntuado ninguna serie — abre una y toca las estrellas.",
  "No movie ratings yet — open a movie and tap the stars.":
    "Aún no has puntuado ninguna película — abre una y toca las estrellas.",
  "No game ratings yet — open a game and tap the stars.":
    "Aún no has puntuado ningún juego — abre uno y toca las estrellas.",
  "Share profile": "Compartir perfil",
  "rated": "puntuada",
  "today": "hoy",
  "yesterday": "ayer",
  "days ago": "días",
  // Whole sentence, not "days ago" + a number: es puts the count in the middle.
  "{days} days ago": "hace {days} días",
  "Sharing lands with friends (Phase 4)": "Compartir llega con los amigos (fase 4)",
  "Invites": "Invitaciones",
  "Create invite": "Crear invitación",
  "No invites yet — create one to share.": "Aún no hay invitaciones — crea una para compartir.",
  // Invite states. The badge shows the bare word; the row below names the
  // redeemer when there is one, so both come from the same three keys.
  "Used": "Usada",
  "Used by @{handle}": "Usada por @{handle}",
  "Expired": "Caducada",
  "Unused": "Sin usar",

  // ---- Friends / social ----
  "Who you watch with — their activity, their favorites.": "Con quién ves series — su actividad y sus favoritas.",
  "Friend activity": "Actividad de amigos",
  /* Activity-feed verbs. Prefixed because English reuses these words in other
     senses that need different Spanish: the "Watched" label is "Visto", the
     "Rated" stat is "Puntuadas", the "Added" badge is "Añadida". A key names a
     meaning, not a word — an unprefixed "Watched" cannot be both. */
  "activity: watched": "visto",
  "activity: Watched": "Vio",
  "activity: Rated": "Puntuó",
  "activity: Added": "Añadió",
  /* Explore's activity feed writes whole sentences instead of a verb + a noun,
     because {name} and {eps} are bold <b> nodes the component slots back in
     after translating — that way es can move them ("vio {eps} de {name}"). */
  "rated {name}": "puntuó {name}",
  "added {name} to their watchlist": "añadió {name} a su lista",
  "watched {eps} of {name}": "vio {eps} de {name}",
  "started watching {name}": "empezó a ver {name}",
  "finished season {season} of {name}": "terminó la temporada {season} de {name}",
  /* Your own rows in that same feed. English reuses the third-person verb and
     Spanish cannot ("vio" vs "viste"), so these are separate keys — prefixed,
     with an English entry below, since "self:" must never reach the screen. */
  "self: rated {name}": "puntuaste {name}",
  "self: added {name} to their watchlist": "añadiste {name} a tu lista",
  "self: watched {eps} of {name}": "viste {eps} de {name}",
  /* Los juegos (0074). El evento por debajo es el MISMO watch_event del
     episodio sintético que en cine, y aun así la frase es otra: lo que ese
     evento significa en un juego es que te salieron los créditos, no que lo
     hayas visto. Y la lista a la que se añade se llama "pendientes", que es el
     nombre del cubo de la biblioteca — decirle "lista" a secas obligaría a
     recordar cuál. */
  "finished {name}": "terminó {name}",
  "self: finished {name}": "terminaste {name}",
  "added {name} to their backlog": "añadió {name} a sus pendientes",
  "self: added {name} to their backlog": "añadiste {name} a tus pendientes",
  /* La biblioteca, que es la tercera lista (0077). No la decide el medio sino
     la fila: un juego marcado "Lo tengo" NO está en pendientes, así que decir
     que se añadió ahí sería mentir sobre dónde cayó. Es lo que pasa con todo
     lo que entra por la importación de Steam. */
  "added {name} to their library": "añadió {name} a su biblioteca",
  "self: added {name} to their library": "añadiste {name} a tu biblioteca",
  /* Y las plegadas: "añadió 39 juegos a su biblioteca". El sustantivo va
     aparte ({things}) porque en español lleva género y el orden de la frase no
     es el inglés — que es justo para lo que estas claves son la frase entera y
     no trozos encadenados. */
  "added {count} {things} to their library": "añadió {count} {things} a su biblioteca",
  "self: added {count} {things} to their library": "añadiste {count} {things} a tu biblioteca",
  "added {count} {things} to their backlog": "añadió {count} {things} a sus pendientes",
  "self: added {count} {things} to their backlog": "añadiste {count} {things} a tus pendientes",
  "added {count} {things} to their watchlist": "añadió {count} {things} a su lista",
  "self: added {count} {things} to their watchlist": "añadiste {count} {things} a tu lista",
  /* El desglose de un día en la rejilla de actividad (0082): "3 episodios · 1
     película · 20 ago". Tres frases y no una con el nombre del medio dentro,
     por lo de siempre: el género arrastra, y de un juego no se dice que se vio
     sino que se terminó. */
  "heat: {n} episode": "{n} episodio",
  "heat: {n} episodes": "{n} episodios",
  "heat: {n} movie": "{n} película",
  "heat: {n} movies": "{n} películas",
  "heat: {n} game finished": "{n} juego terminado",
  "heat: {n} games finished": "{n} juegos terminados",
  /* La década de una película, en el perfil de gustos. Llegan las dos formas
     del número y cada idioma coge la suya: el inglés dice "1990s" y el español
     "los 90" — pero "los 2000", no "los 00", así que el corte de dos cifras lo
     decide quien llama. */
  "decade: {full}": "los {short}",
  "games": "juegos",
  "movies": "películas",
  "See which ones": "Ver cuáles",
  "+{n} more — the rest are in their library": "+{n} más — el resto, en su biblioteca",
  // Reactions on those rows (0058)
  "React": "Reaccionar",
  "Reaction": "Reacción",
  "Reactions": "Reacciones",
  "When someone reacts to your activity": "Cuando alguien reacciona a tu actividad",
  "{name} reacted {emoji} to {show}": "{name} reaccionó {emoji} a {show}",
  "{names} reacted to {show}": "{names} reaccionaron a {show}",
  "{a} and {b}": "{a} y {b}",
  "{a} and {n} more": "{a} y {n} más",
  "Someone": "Alguien",
  "Clear": "Vaciar",
  /* What each emoji means, spoken. Screen readers get no name from an emoji,
     so every chip and palette button carries one of these. */
  "Love it": "Me encanta",
  "Brilliant": "Brutal",
  "Funny": "Qué risa",
  "Shocking": "Qué fuerte",
  "Want to watch": "Me lo apunto",
  "Boring": "Qué aburrimiento",
  "Rubbish": "Vaya truño",
  "{reaction}, {count}: {names}": "{reaction}, {count}: {names}",
  "Remove my reaction": "Quitar mi reacción",
  "Taste match": "Afinidad de gustos",
  "Friends stats": "Estadísticas de amigos",
  "What to watch next, score comparisons, shared stinkers": "Qué ver, comparativa de notas y los truños compartidos",
  "See how your ratings line up with your friends'": "Mira cómo encajan tus notas con las de tus amigos",
  "Closest match:": "Mayor afinidad:",
  "Recommended by friends": "Recomendadas por amigos",
  "Nothing to recommend — you've seen everything your friends rated.":
    "Nada que recomendar — has visto todo lo que tus amigos han puntuado.",
  "Your scores vs theirs": "Tus notas contra las suyas",
  "No overlap yet — rate a few shows your friends also scored.":
    "Sin coincidencias aún — puntúa series que tus amigos también hayan puntuado.",
  "Worst watched together": "Lo peor visto en grupo",
  "No shared stinkers yet — lucky you.": "Aún no hay truños compartidos — suerte la tuya.",
  "The friend-group scoreboard — what to watch next, how your scores compare, and the shows everyone regrets.":
    "El marcador del grupo — qué ver, cómo comparan tus notas y las series de las que todos os arrepentís.",
  "No friends yet — add someone on the Friends tab to unlock the friends stats.":
    "Aún no tienes amigos — añade a alguien en la pestaña Amigos para desbloquear las estadísticas.",
  "friend rated it": "amigo la puntuó",
  "friends rated it": "amigos la puntuaron",
  "You": "Tú",
  "avg": "media",
  "handle": "usuario",
  "No one with that exact handle.": "Nadie con ese usuario exacto.",
  "Already connected": "Ya conectados",
  "Requests": "Solicitudes",
  "wants to connect": "quiere conectar",
  "In your library": "En tu biblioteca",
  "Add to your library": "Añadir a tu biblioteca",
  // Same two states as above, but as the a11y label that names the show.
  "{name} is in your library": "{name} está en tu biblioteca",
  "Add {name} to your library": "Añadir {name} a tu biblioteca",
  "No friends yet — add someone by their @handle, or share an invite.":
    "Aún no tienes amigos — añade a alguien por su @usuario o comparte una invitación.",
  "{count} pending sent request.": "{count} solicitud enviada pendiente.",
  "{count} pending sent requests.": "{count} solicitudes enviadas pendientes.",
  "Profile not available": "Perfil no disponible",
  "This profile is private or not one of your friends.": "Este perfil es privado o no es de uno de tus amigos.",
  "Newest first": "Las más recientes primero",
  "Oldest first": "Las más antiguas primero",
  "Highest first": "Las mejores primero",
  "Lowest first": "Las peores primero",
  "On": "Por",
  /* Los tres bloques de "ahora mismo" de la ficha de un amigo. Cada uno dice lo
     que se puede decir de SU medio: de una serie, que le quedan episodios; de
     un juego, que lo está jugando; y de cine, lo último — una película no se
     deja a medias, así que "viendo ahora" de una peli no significa nada. */
  "Watching now": "Viendo ahora",
  "Playing now": "Jugando ahora",
  "Recently watched": "Vistas hace poco",
  /* El verbo de la línea de debajo del nombre en la lista de amigos, uno por
     estado (domain/friendNow). Prefijados porque nombran un significado y no
     una palabra: el "Watching" sin prefijo es el cubo de Mis series. */
  "friends: Watching": "Viendo",
  "friends: Just watched": "Acaba de ver",
  "friends: Playing": "Jugando a",
  "friends: Just finished": "Se ha terminado",
  "Shows": "Series",
  "Episodes": "Episodios",
  /* La cifra de "todo lo que ha visto" de la cabecera de un amigo. Prefijada,
     como los verbos del muro y por lo mismo: el "Watched" sin prefijo ya es
     "Visto" (la etiqueta de un episodio marcado) y una clave nombra un
     significado, no una palabra.

     Y NO dice "Episodios" aunque venga de `rpc_friend_snapshot.stats.episodes`:
     esa cuenta TODOS sus watch_events, y una película vista y un juego
     terminado escriben uno igual que un episodio (0067, 0071). Llamarlo
     episodios era la etiqueta prestada de siempre. */
  "stat: Watched": "Vistos",
  "Rated": "Puntuadas",
  "Est. watch time": "Tiempo estimado",
  // es needs a "de" the English doesn't, so the percentage travels in the key.
  "{pct}% taste match": "{pct}% de afinidad",
  "No taste match yet": "Aún sin afinidad",
  "shows in common": "series en común",
  "Rate shows you've both seen and the match score appears.":
    "Puntuad series que hayáis visto los dos y aparecerá la afinidad.",
  "Shared taste:": "Gustos compartidos:",
  "Filter shows": "Filtrar series",
  "Nothing here.": "Nada por aquí.",
  "Recent activity": "Actividad reciente",
  "No activity yet.": "Aún sin actividad.",
  "You both rated": "Puntuadas por los dos",
  // Friend profile: section tabs, the shows filter/sort strips, score badges.
  "Overview": "Resumen",
  "Activity": "Actividad",
  "Compare": "Comparar",
  "You both follow": "Seguís los dos",
  "You don't follow": "No la sigues",
  "Their rating": "Su nota",
  "Critic rating": "Nota de la crítica",
  "Air date": "Fecha de emisión",
  "Their score": "Su nota",
  "Friends' average": "Media de amigos",
  "Group average (yours included)": "Media del grupo (tú incluido)",
  // Head-to-head verdicts. Sentence-cased and standalone here; the lowercase
  // "you basically agree" above is a fragment inside a Taste-page count.
  "Same score": "Misma nota",
  "You basically agree": "Básicamente coincidís",
  "You strongly disagree": "Discrepáis totalmente",
  "Slightly different takes": "Opiniones algo distintas",
  "You haven't both rated the same show yet. Rate one you've both seen and it shows up here.":
    "Aún no habéis puntuado ninguna serie los dos. Puntuad alguna en común y aparecerá aquí.",
  // {plus} is the inline + icon, slotted back after translation.
  "Ring = you follow it too · {plus} adds to your library · bar = their progress.":
    "Anillo = tú también la sigues · {plus} la añade a tu biblioteca · barra = su progreso.",

  // ---- Explore ----
  "Find your next show — starting with what your friends love.":
    "Encuentra tu próxima serie — empezando por lo que encanta a tus amigos.",
  "Search shows, genres, networks…": "Busca series, géneros, cadenas…",
  "Trending this week": "Tendencias de la semana",
  "What everyone's watching, via TMDB": "Lo que ve todo el mundo, vía TMDB",
  "Discover": "Descubrir",
  "Popular now": "Popular ahora",
  "Popular with friends": "Popular entre amigos",
  "Most popular for the selected years": "Lo más popular de los años elegidos",
  "New shows and fresh seasons, ranked by buzz": "Series nuevas y temporadas recientes, por repercusión",
  "The best of the catalog, ranked by TMDB score": "Lo mejor del catálogo, por nota de TMDB",
  "Shows your friends are watching, most friends first": "Series que ven tus amigos, con más amigos primero",
  "No popular shows match these filters.": "Ninguna serie popular encaja con estos filtros.",
  "No top-rated shows match these filters.": "Ninguna serie top encaja con estos filtros.",
  "No shows from your friends match these filters.": "Ninguna serie de tus amigos encaja con estos filtros.",
  "Add a friend to see what they're watching.": "Añade un amigo para ver qué está viendo.",
  "All genres": "Todos los géneros",
  "genres ": "géneros",
  "Filters": "Filtros",
  "Genres": "Géneros",
  "Years": "Años",
  "From:": "Desde:",
  "To:": "Hasta:",
  "From": "Desde",
  "To": "Hasta",
  "Any": "Cualquiera",
  "Clear filters": "Quitar filtros",
  "Show more": "Mostrar más",
  "List view": "Vista de lista",
  "Added": "Añadida",
  "hidden show": "serie oculta",
  "hidden shows": "series ocultas",
  "hidden movie": "película oculta",
  "hidden movies": "películas ocultas",
  "hidden game": "juego oculto",
  "hidden games": "juegos ocultos",
  "Collections": "Colecciones",
  "Collection": "Colección",
  "You already follow (or hid) everything here.": "Ya sigues (u ocultaste) todo lo de aquí.",
  "Nothing here yet.": "Aún no hay nada aquí.",

  // ---- Taste page ----
  "How your ratings line up with your friends' — who scores like you, and which shows split you.":
    "Cómo encajan tus notas con las de tus amigos — quién puntúa como tú y qué series os dividen.",
  "Affinity ranking": "Ranking de afinidad",
  "Where you clash": "Donde chocáis",
  "Where you agree": "Donde coincidís",
  "No friends yet — add someone on the Friends tab to compare taste.":
    "Aún no tienes amigos — añade a alguien en la pestaña Amigos para comparar gustos.",
  "Rate a few shows first — your taste match is built from the shows you and your friends both scored.":
    "Puntúa algunas series primero — la afinidad se calcula con las series que habéis puntuado tú y tus amigos.",
  "None of your friends rated a show you rated — yet. Nudge them to score something.":
    "Ningún amigo ha puntuado una serie que tú hayas puntuado — aún. Anímalos a puntuar algo.",
  "Based on the shows you both rated — the more you share, the more the score trusts it.":
    "Basado en las series que ambos puntuasteis — cuantas más compartáis, más fiable es el porcentaje.",
  /* Las mismas frases en cine y en juegos. Tres y no una con el medio
     interpolado porque el género arrastra: "puntuadas" no vale para juegos y
     "la puntuó" dicho de uno habla de otra cosa (domain/tasteScope). */
  "Rate a few movies first — your taste match is built from the movies you and your friends both scored.":
    "Puntúa algunas películas primero — la afinidad se calcula con las películas que habéis puntuado tú y tus amigos.",
  "None of your friends rated a movie you rated — yet. Nudge them to score something.":
    "Ningún amigo ha puntuado una película que tú hayas puntuado — aún. Anímalos a puntuar algo.",
  "Based on the movies you both rated — the more you share, the more the score trusts it.":
    "Basado en las películas que ambos puntuasteis — cuantas más compartáis, más fiable es el porcentaje.",
  "movies rated in common": "puntuadas en común",
  "movies in common": "películas en común",
  "rated the movie": "la puntuó",
  "friends rated the movie": "amigos la puntuaron",
  "friend rated the movie": "amigo la puntuó",
  "No overlap yet — rate a few movies your friends also scored.":
    "Sin coincidencias aún — puntúa películas que tus amigos también hayan puntuado.",
  "Rate a few games first — your taste match is built from the games you and your friends both scored.":
    "Puntúa algunos juegos primero — la afinidad se calcula con los juegos que habéis puntuado tú y tus amigos.",
  "None of your friends rated a game you rated — yet. Nudge them to score something.":
    "Ningún amigo ha puntuado un juego que tú hayas puntuado — aún. Anímalos a puntuar algo.",
  "Based on the games you both rated — the more you share, the more the score trusts it.":
    "Basado en los juegos que ambos puntuasteis — cuantos más compartáis, más fiable es el porcentaje.",
  "games rated in common": "puntuados en común",
  "games in common": "juegos en común",
  "rated the game": "lo puntuó",
  "friends rated the game": "amigos lo puntuaron",
  "friend rated the game": "amigo lo puntuó",
  "No overlap yet — rate a few games your friends also scored.":
    "Sin coincidencias aún — puntúa juegos que tus amigos también hayan puntuado.",
  "rated in common": "puntuadas en común",
  "you basically agree": "básicamente coincidís",
  "clash on": "chocáis en",
  "rated it": "la puntuó",
  "Tap a friend for the full 1-on-1 comparison": "Toca un amigo para la comparativa completa 1 a 1",
  "Them": "Ellos",
  "No shared ratings yet with {friends}.": "Aún no hay notas compartidas con {friends}.",

  // ---- Search palette ----
  "Search TV shows…": "Busca series…",
  "Search movies…": "Busca películas…",
  "Search games…": "Busca juegos…",
  "Search movies": "Buscar películas",
  "Search games": "Buscar juegos",
  "No results.": "Sin resultados.",
  "Searching…": "Buscando…",
  "Type to search TMDB.": "Escribe para buscar en TMDB.",
  "navigate": "navegar",
  "open": "abrir",
  "TMDB via Reel proxy": "TMDB vía el proxy de Reel",

  // ---- Person page ----
  "Known for": "Conocido por",
  // Deliberately short: it shares a column with the status labels and sits
  // beside the show title in a 328px row — see PersonPage.
  "Not following": "Sin seguir",
  "Your score": "Tu nota",
  "Read more": "Ver más",
  "Show less": "Ver menos",
  // TMDB known_for_department values (English in the API payload).
  "Acting": "Interpretación",
  "Directing": "Dirección",
  "Writing": "Guion",
  "Production": "Producción",
  "{age} years old": "{age} años",

  // ---- Poster lightbox ----
  "View poster": "Ver el póster",
  "Close": "Cerrar",
  // a11y labels that name a show — the only text a screen reader gets off a
  // poster tile or a mark-watched check, so they carry the whole sentence.
  "{name} — open details": "{name} — abrir detalles",
  "Mark {name} {se} watched": "Marcar {name} {se} como visto",

  // ---- Landing (public marketing page) ----
  "Features": "Funciones",
  "Import": "Importar",
  "Log in": "Inicia sesión",
  "Sign up": "Regístrate",
  // ---- Public legal pages ----
  "Back to Reel": "Volver a Reel",
  "Last updated": "Última actualización",
  "Privacy Policy": "Política de Privacidad",
  "Terms of Service": "Términos del Servicio",
  "Privacy": "Privacidad",
  "Terms": "Términos",
  "Always know what to watch": "Siempre sabrás qué ver",
  "tonight": "esta noche",
  "Reel keeps every show you follow in one place — what's next, when it returns, and what your friends thought of it. Fast, beautiful, and yours.":
    "Reel guarda todas las series que sigues en un solo sitio: qué toca ver, cuándo vuelven y qué les parecieron a tus amigos. Rápido, bonito y tuyo.",
  "Create your account": "Crea tu cuenta",
  "I already have an account": "Ya tengo cuenta",
  "TONIGHT FOR YOU": "ESTA NOCHE PARA TI",
  "Up next": "Siguientes",
  "The essentials": "Lo esencial",
  "Everything a tracker": "Todo lo que un tracker",
  "should": "debería",
  "be.": "ser.",
  // "Pick up where you left off" already exists in the Tonight section above.
  "Reel tracks every episode you watch and lines up the next one — per show, per season, automatically.":
    "Reel registra cada episodio que ves y te prepara el siguiente: por serie y por temporada, automáticamente.",
  "Never miss a premiere": "No te pierdas ningún estreno",
  "A calendar of returns and new episodes for the shows you follow, in your timezone.":
    "Un calendario con regresos y episodios nuevos de tus series, en tu zona horaria.",
  "THU": "JUE",
  "FRI": "VIE",
  "SUN": "DOM",
  "Premiere": "Estreno",
  "Watch with your people": "Ve series con los tuyos",
  "taste match": "afinidad",
  "Compare ratings with friends, see what the group is into, and steal your next show.":
    "Compara notas con tus amigos, mira qué engancha al grupo y róbales tu próxima serie.",
  "Your year in television": "Tu año en series",
  "Heatmap, streaks, hours and top networks — stats that make your watching a story.":
    "Mapa de calor, rachas, horas y cadenas top: estadísticas que convierten lo que ves en una historia.",
  "day streak": "días seguidos",
  "Build your canon": "Construye tu canon",
  "Half-star ratings on episodes and seasons. Your history becomes the best recommendation engine.":
    "Notas con medias estrellas en episodios y temporadas. Tu historial se convierte en el mejor recomendador.",
  "“The Wire” · S4 — rated 4.5": "«The Wire» · T4 — nota 4,5",
  "TV Time refugee?": "¿Refugiado de TV Time?",
  "Bring your whole": "Tráete todo tu",
  "history": "historial",
  "with you.": "contigo.",
  "Upload your TV Time export and Reel rebuilds your library — shows, seen episodes and every rating. Years of watching, nothing lost.":
    "Sube tu exportación de TV Time y Reel reconstruye tu biblioteca: series, episodios vistos y todas tus notas. Años de historial, sin perder nada.",
  // a11y / tooltip strings that name a show — see tv() for the {placeholder}.
  "Watched — tap to clear": "Visto — toca para desmarcar",
  "Mark all {count} watched": "Marcar los {count} como vistos",
  "Hide {name} from suggestions": "Ocultar {name} de las sugerencias",
  "Restore {name} to suggestions": "Devolver {name} a las sugerencias",
  "Your watchlist is": "Tu lista de pendientes te está",
  "waiting": "esperando",
  "Reel is in invite-only beta. Got a code from a friend? You're two minutes away from tonight's episode.":
    "Reel está en beta solo con invitación. ¿Tienes un código de un amigo? Estás a dos minutos del episodio de esta noche.",

  // ---- Notifications panel ----
  "Mark all read": "Marcar todo leído",
  "You're all caught up.": "Estás al día.",
  // Row titles (singular — the settings toggles above use the plural forms).
  "New episode": "Nuevo episodio",
  "Friend request": "Solicitud de amistad",
  "Import finished": "Importación terminada",
  // Row bodies. {name} carries the already-quoted episode title or "" — the
  // whole clause is one key so a language can move it off the end.
  "A show": "Una serie",
  "{show} S{season} · E{episode}{name} just aired": "{show} S{season} · E{episode}{name} acaba de emitirse",
  "{count} shows imported from TV Time": "{count} series importadas de TV Time",

  // ---- Import ----
  "Importing…": "Importando…",
  "Drop your export zip here": "Suelta aquí tu zip",
  "or click to choose · max 25MB": "o haz clic para elegirlo · máx. 25MB",
  "Import complete": "Importación completada",
  "Import failed": "La importación falló",
  "Queued…": "En cola…",
  "Shows matched": "Series encontradas",
  "Episodes marked": "Episodios marcados",
  "Couldn't match": "Sin coincidencia",
  "Importing… {done} / {total} shows": "Importando… {done} / {total} series",
  "Couldn't match: {shows} — add them by hand with ⌘K.":
    "Sin coincidencia: {shows} — añádelas a mano con ⌘K.",

  // ---- Export ----
  "Shows you follow": "Series que sigues",
  "Every episode you've marked watched": "Cada episodio que marcaste como visto",
  "Your show ratings": "Tus notas de series",
  "Preparing…": "Preparando…",
  "Download my data": "Descargar mis datos",

  /* ---- Lo que hace un amigo con ESTE título (ficha de cine y de juegos) ----
     Con prefijo porque no son las palabras de los cubos: en tu biblioteca el
     cubo se llama "Sin empezar" y hablando de otra persona eso no se entiende
     ("¿sin empezar qué?"). En tercera persona y con el verbo delante, que es
     como se cuenta lo que hace alguien.

     El género arrastra, y por eso son dos juegos de claves y no uno con el
     nombre del medio interpolado: "la tiene pendiente" (la película) y "lo
     tiene pendiente" (el juego) no se arreglan con una sola frase. */
  "friend: Not out yet": "Aún no ha salido",
  "friend: On their watchlist": "La tiene pendiente",
  "friend: Watched it": "La ha visto",
  "friend: In their backlog": "Lo tiene pendiente",
  "friend: Owns it": "Lo tiene",
  "friend: Playing it": "Lo está jugando",
  "friend: Keeps playing it": "Sigue jugándolo",
  "friend: Finished it": "Se lo ha terminado",
  "friend: Dropped it": "Lo dejó",

  // ---- Toasts ----
  "Couldn't load — check your connection and retry": "No se pudo cargar — revisa tu conexión y reintenta",
  "You're offline — changes are paused": "Sin conexión — los cambios quedan en pausa",

  // ---- El resumen del año (features/recap) ----
  "Copy": "Copiar",
  "Share": "Compartir",
  "hour": "hora",
  "The days of {year} with something watched or finished": "Los días de {year} con algo visto o terminado",
  "recap: Series": "Series",
  "recap: Films": "Cine",
  "recap: Games": "Juegos",
  "recap: Finished game": "Juego terminado",
  "recap: show": "serie",
  "recap: shows": "series",
  "recap: film": "película",
  "recap: films": "películas",
  "recap: game": "juego",
  "recap: games": "juegos",
  "recap: episode": "episodio",
  "recap: episodes": "episodios",
  "recap: watching": "series y cine",
  "recap: Show": "Serie",
  "recap: Film": "Película",
  "recap: Game": "Juego",
  "recap: You": "Tú",
  "recap: Start": "Empezar",
  "IGDB average": "Media en IGDB",
  "TMDB average": "Media en TMDB",
  "My {year}: {persona}": "Mi {year}: {persona}",
  "My {year}": "Mi {year}",
  "{name}, your year had {n} frames": "{name}, tu año tuvo {n} fotogramas",
  "Let's light them up.": "Vamos a encenderlos.",
  "In {year} you moved into Reel": "En {year} te mudaste a Reel",
  "There isn't a year to sum up yet, but we already know what you like.": "Aún no hay un año que resumir, pero ya sabemos qué te gusta.",
  "rating given": "nota puesta",
  "ratings given": "notas puestas",
  "Mark what you watch in {next} and next January you'll have the whole recap.": "Marca lo que veas en {next} y el próximo enero tendrás el resumen entero.",
  "This is your profile": "Este es tu perfil",
  "You imported your history when you joined Reel. It goes back to {year}.": "Importaste tu historial al llegar a Reel. Empieza en {year}.",
  "You imported your history when you joined Reel.": "Importaste tu historial al llegar a Reel.",
  "From here on, only what you watched and played in {year} counts.": "A partir de aquí solo cuenta lo que viste y jugaste en {year}.",
  "Almost one whole day": "Casi un día entero",
  "Almost {n} whole days": "Casi {n} días enteros",
  "More than one whole day": "Más de un día entero",
  "More than {n} whole days": "Más de {n} días enteros",
  "One whole day": "Un día entero",
  "{n} whole days": "{n} días enteros",
  "of films": "de cine",
  "of series": "de series",
  "of series and films": "de series y cine",
  "Day {n}": "Día {n}",
  "Each block is a whole day.": "Cada bloque es un día entero.",
  "{n} days with something to tell": "{n} días con algo que contar",
  "**{month}** was your month, with one episode.": "**{month}** fue tu mes, con un episodio.",
  "**{month}** was your month, with {n} episodes.": "**{month}** fue tu mes, con {n} episodios.",
  "In **{month}**, none.": "En **{month}**, ninguno.",
  "In **{month}** you watched one.": "En **{month}** viste uno.",
  "In **{month}** you watched {n}.": "En **{month}** viste {n}.",
  "The show you gave the most hours to": "La serie a la que más horas diste",
  "one episode": "un episodio",
  "{n} episodes": "{n} episodios",
  "{n} seasons": "{n} temporadas",
  "You watched {episodes} episodes of {shows} series.": "Viste {episodes} episodios de {shows} series.",
  "One film this year": "Una película este año",
  "{N} films this year": "{N} películas este año",
  "One film, and you gave it {score} out of 10": "Una película, y le diste un {score}",
  "{N} films, and you gave the best {score} out of 10": "{N} películas, y a la mejor le diste un {score}",
  "You gave it {score}": "Le diste un {score}",
  "You finished one game": "Terminaste un juego",
  "You finished {n} games": "Terminaste {n} juegos",
  "The game that keeps you coming back": "El juego al que siempre vuelves",
  "in **{game}** since you've had it, not just this year.": "llevas en **{game}** desde que lo tienes, no solo este año.",
  "{day} is your day": "El {day} es tu día",
  "{n} of the {total} episodes you marked as you went landed on a {day}.": "{n} de los {total} episodios que marcaste sobre la marcha cayeron en {day}.",
  "{n} of your {total} episodes landed on a {day}.": "{n} de tus {total} episodios cayeron en {day}.",
  "of what you marked in the app was between {from} and {to}.": "de lo que marcaste en la app fue de {from} a {to}.",
  "You against the world": "Tú contra el mundo",
  "Where your score strayed furthest from the average.": "Donde tu nota más se separó de la media.",
  "A 10, no arguments": "Un 10 sin discusión",
  "You liked it more than most": "Te gustó más que a la mayoría",
  "It didn't win you over": "No te hizo tanta gracia",
  "One show none of your friends have watched": "Una serie que no ha visto ninguno de tus amigos",
  "{N} shows none of your friends have watched": "{N} series que no ha visto ninguno de tus amigos",
  "You're in good company": "Vas bien acompañado de gustos",
  "At the other end, {n} of your friends have watched {names}.": "En el otro extremo, {names}: la han visto {n} de tus amigos.",
  "At the other end, {names}: {n} of your friends have watched each.": "En el otro extremo, {names}: cada una la han visto {n} de tus amigos.",
  "{n} of your {total} episodes were {genre}, with {names} in the lead.": "{n} de tus {total} episodios fueron de {genre}, con {names} a la cabeza.",
  "{n} of {total} episodes were {genre}, with {names} in the lead.": "{n} de {total} episodios fueron de {genre}, con {names} a la cabeza.",
  "Above all {genre}, with {names} in the lead.": "Sobre todo {genre}, con {names} a la cabeza.",
  "Your {year} character": "Tu personaje de {year}",
  "{n} of {total} seats lit": "{n} de {total} butacas encendidas",
  "Each seat is an episode. The dark ones gave you this character.": "Cada butaca es un episodio. Las oscuras te dieron este personaje.",
  "Each seat is one percent of your episodes. The dark ones gave you this character.": "Cada butaca es el uno por ciento de tus episodios. Las oscuras te dieron este personaje.",
  "Studio audience": "Público de plató",
  "People chatting on a sofa. There is always room for one more interview.": "Gente charlando en un sofá. Siempre cabe una entrevista más.",
  "Couch judge": "Jurado de sofá",
  "Someone always goes home, and it is never who it should be.": "Siempre se va alguien, y nunca quien debía.",
  "On a fact-finding mission": "En misión informativa",
  "Every episode ends with something to tell at dinner.": "Cada episodio acaba con algo que contar en la cena.",
  "Drawn that way": "Alma de dibujo",
  "Flesh-and-blood actors are overrated.": "Los actores de carne y hueso están sobrevalorados.",
  "Couch detective": "Detective de sofá",
  "The culprit was clear by minute ten.": "El culpable estaba claro en el minuto diez.",
  "From another planet": "De otro planeta",
  "Less and less happens here on Earth.": "En la Tierra cada vez pasan menos cosas.",
  "Stunt double": "Doble de acción",
  "If nothing blows up, was it even an episode?": "Si no explota nada, ¿ha sido un episodio?",
  "Easy laugh": "Risa fácil",
  "The rest of the day is serious enough.": "Para cosas serias ya está el resto del día.",
  "Lump in the throat": "Nudo en la garganta",
  "Tissues within reach, just in case.": "Pañuelos a mano, por si acaso.",
  "Restless remote": "Mando inquieto",
  "A bit of everything: no single genre wins.": "Un poco de todo: no gana ningún género.",
  "Regular seat": "Butaca fija",
  "A year of films, not of seasons.": "Un año de películas, no de temporadas.",
  "One more game": "Una partida más",
  "The sofa was for playing.": "El sofá era para jugar.",
  "{name}'s {year}": "El {year} de {name}",
  "{year} in series, films and games": "Su {year} en series, cine y juegos",
  "Series, films and games": "Series, cine y juegos",
  "The titles, their covers and what you imported": "Los títulos, sus carátulas y lo que importaste",
  "Hours and episodes": "Horas y episodios",
  "How much you watched this year": "Cuánto viste este año",
  "My ratings": "Mis notas",
  "And where you stray from the rest": "Y dónde te separas del resto",
  "My grid of days": "Mi cuadrícula de días",
  "On which dates you watched something": "En qué fechas viste algo",
  "My schedule": "Mis horarios",
  "The day of the week and the time you watch things": "El día de la semana y la hora a la que ves cosas",
  "Choose what they see": "Elige qué se ve",
  "Anyone with the link can open it, no account needed. Your friends' things never show.": "Lo abre cualquiera que tenga el enlace, sin cuenta. Lo de tus amigos no sale nunca.",
  "That didn't go through. Try again.": "No ha salido. Prueba otra vez.",
  "Creating link…": "Creando el enlace…",
  "Create link": "Crear enlace",
  "Send link": "Enviar enlace",
  "Save image": "Guardar imagen",
  "Turn off link": "Desactivar enlace",
  "Go to Reel": "Ir a Reel",
  "Done. We won't email you your recap again.": "Hecho. No te mandaremos más el resumen por correo.",
  "Stop getting the yearly recap by email?": "¿Dejar de recibir el resumen del año por correo?",
  "It arrives once a year. The recap itself will still be here.": "Llega una vez al año. El resumen seguirá estando aquí.",
  "Don't email it to me": "No me lo mandes",
  "Card {n} of {total}": "Tarjeta {n} de {total}",
  "See my profile": "Ver mi perfil",
  "See what's on tonight": "Ver qué toca esta noche",
  "Share my {year}": "Compartir mi {year}",
  "Watch again": "Ver otra vez",
  "Only you see this card": "Esta tarjeta solo la ves tú",
  "We couldn't load your recap": "No hemos podido cargar tu resumen",
  "Check your connection and try again.": "Mira tu conexión y prueba otra vez.",
  "There's no recap here yet": "Aquí todavía no hay ningún resumen",
  "When yours is ready, you'll find it at this address.": "Cuando el tuyo esté listo, estará en esta dirección.",
  "Rated it {score}": "Le puso un {score}",
  "episodes of one show": "episodios de una serie",
  "episodes of {n} shows": "episodios de {n} series",
  "finished game": "juego terminado",
  "finished games": "juegos terminados",
  "What Reel is": "Qué es Reel",
  "One day with something watched or finished.": "Un día con algo visto o terminado.",
  "{n} days with something watched or finished. Each lit frame is one.": "{n} días con algo visto o terminado. Cada fotograma encendido es uno.",
  "{hours} hours with {show}": "{hours} horas con {show}",
  "Finished on {date}": "Terminado el {date}",
  "No rating yet": "Sin nota todavía",
  "The best one got {score}": "La mejor se llevó un {score}",
  "One game finished": "Un juego terminado",
  "{N} games finished": "{N} juegos terminados",
  "Character of the year": "Personaje del año",
  "{name} against the world": "{name} contra el mundo",
  "Above the average": "Por encima de la media",
  "Below the average": "Por debajo de la media",
  "{day} is the day": "El {day} es el día",
  "And {n}% of what was marked in the app was between {from} and {to}.": "Y el {n} % de lo que marcó en la app fue de {from} a {to}.",
  "{name}'s profile": "El perfil de {name}",
  "The history imported on joining Reel, from before and beyond this year.": "El historial que importó al llegar a Reel, no solo lo de este año.",
  "Reel keeps what you watch and what you play": "Reel guarda lo que ves y lo que juegas",
  "It's a small app made for a group of friends, and you join by invitation. If you'd like one, ask {name}.": "Es una app pequeña, hecha para un grupo de amigos, y se entra con invitación. Si quieres la tuya, pídesela a {name}.",
  "I have an invitation": "Tengo una invitación",
  "We couldn't load this recap": "No hemos podido cargar este resumen",
  "This link is no longer active": "Este enlace ya no está activo",
  "Whoever shared it may have turned it off.": "Puede que quien lo compartió lo haya desactivado.",
};

/* English normally needs no dictionary — the keys ARE the English. The
   exception is a context-prefixed key like "activity: Watched", whose prefix
   disambiguates a meaning and must never reach the screen. Those get an English
   entry too, so the fallback prints the word rather than the key. */
const EN: Record<string, string> = {
  "tab: Announced": "Announced",
  "self: watched {name}": "watched {name}",
  "activity: watched": "watched",
  "activity: Watched": "Watched",
  "activity: Rated": "Rated",
  "activity: Added": "Added",
  "self: rated {name}": "rated {name}",
  "self: added {name} to their watchlist": "added {name} to your watchlist",
  "games: Releases": "Releases",
  "games: My releases": "My releases",
  "games: Announced": "Announced",
  "games: Tonight": "Play",
  "games: Finished": "Finished",
  "games: Added": "Added",
  "games: Rated": "Rated",
  "shows: Rated": "Rated",
  "games bucket: Finished": "Finished",
  "games bucket: Upcoming": "Upcoming",
  "games bucket: All": "All",
  "self: watched {eps} of {name}": "watched {eps} of {name}",
  "self: finished {name}": "finished {name}",
  "self: added {name} to their backlog": "added {name} to your backlog",
  "self: added {name} to their library": "added {name} to your library",
  "self: added {count} {things} to their library": "added {count} {things} to your library",
  "self: added {count} {things} to their backlog": "added {count} {things} to your backlog",
  "self: added {count} {things} to their watchlist": "added {count} {things} to your watchlist",
  "stat: Watched": "Watched",
  "heat: {n} episode": "{n} episode",
  "heat: {n} episodes": "{n} episodes",
  "heat: {n} movie": "{n} movie",
  "heat: {n} movies": "{n} movies",
  "heat: {n} game finished": "{n} game finished",
  "heat: {n} games finished": "{n} games finished",
  "decade: {full}": "{full}s",
  /* Los estados de un amigo. En inglés el prefijo es lo único que sobra —el
     género no arrastra— pero la entrada tiene que estar igual, o la ficha
     enseñaría la clave con los dos puntos delante. */
  /* Los verbos de la lista de amigos. En inglés el prefijo es lo único que
     sobra, pero la entrada tiene que estar o la tarjeta enseñaría la clave con
     los dos puntos delante. */
  "friends: Watching": "Watching",
  "friends: Just watched": "Just watched",
  "friends: Playing": "Playing",
  "friends: Just finished": "Just finished",
  "friend: Not out yet": "Not out yet",
  "friend: On their watchlist": "On their watchlist",
  "friend: Watched it": "Watched it",
  "friend: In their backlog": "In their backlog",
  "friend: Owns it": "Owns it",
  "friend: Playing it": "Playing it",
  "friend: Keeps playing it": "Keeps playing it",
  "friend: Finished it": "Finished it",
  "friend: Dropped it": "Dropped it",
  "recap: Series": "Series",
  "recap: Films": "Films",
  "recap: Games": "Games",
  "recap: Finished game": "Finished game",
  "recap: show": "show",
  "recap: shows": "shows",
  "recap: film": "film",
  "recap: films": "films",
  "recap: game": "game",
  "recap: games": "games",
  "recap: episode": "episode",
  "recap: episodes": "episodes",
  "recap: watching": "series and films",
  "recap: Show": "Show",
  "recap: Film": "Film",
  "recap: Game": "Game",
  "recap: You": "You",
  "recap: Start": "Start",
};

/** Dictionaries by language. */
const DICTS: Partial<Record<LanguageName, Record<string, string>>> = { en: EN, es: ES };

/** Translate a UI string. Falls back to the English key when the active language
 *  has no dictionary or no entry, so unknown/untranslated strings stay readable. */
export function t(s: string): string {
  return DICTS[lang()]?.[s] ?? s;
}

/** La etiqueta de reseñas de Steam, ya traducida y sin su prefijo.
 *
 *  Las claves van prefijadas ("steam: Positive") porque "Positive" a secas
 *  colisionaría con cualquier otro uso de la palabra en el diccionario. El
 *  prefijo es de la CLAVE, no del texto — y en inglés, que no tiene diccionario
 *  y cae a la clave, se colaba entero a la pantalla: el title de la ficha de un
 *  juego decía "steam: Overwhelmingly Positive". Aquí se quita una vez, y lo
 *  usan la ficha y la insignia de la carátula. */
export function tSteam(label: SteamReviewLabel): string {
  return t(label).replace(/^steam: /, "");
}

/** Translate a string carrying {placeholders}, then fill them.
 *  The dictionary holds the whole sentence rather than fragments so a
 *  translation can move the placeholder — concatenating around a variable locks
 *  English word order into every language. Used for the labels that name a show:
 *  the show's title can't be a dictionary key, but the sentence around it can. */
export function tv(s: string, vars: Record<string, string | number>): string {
  // split/join, not replaceAll: the app's tsc target predates ES2021, and this
  // needs no regex escaping for a placeholder that is already brace-delimited.
  return Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(String(v)), t(s));
}

/* TMDB TV genres — stored in English in the metadata cache, translated per
   language the same way the UI dictionary is. Add a language's map to GENRES. */
const GENRES_ES: Record<string, string> = {
  "Action & Adventure": "Acción y aventura",
  "Animation": "Animación",
  "Comedy": "Comedia",
  "Crime": "Crimen",
  "Documentary": "Documental",
  "Drama": "Drama",
  "Family": "Familiar",
  "Kids": "Infantil",
  "Mystery": "Misterio",
  "News": "Noticias",
  "Reality": "Reality",
  "Sci-Fi & Fantasy": "Ciencia ficción y fantasía",
  "Soap": "Telenovela",
  "Talk": "Programas de entrevistas",
  "War & Politics": "Guerra y política",
  "Western": "Western",
  // Géneros de CINE: otra taxonomía de TMDB, con nombres propios. Comparten
  // clave con los de series los que se llaman igual en inglés (Animation,
  // Comedy, Crime, Documentary, Drama, Family, Mystery, Western) y por eso no
  // se repiten aquí.
  "Action": "Acción",
  "Adventure": "Aventura",
  "Fantasy": "Fantasía",
  "History": "Historia",
  "Horror": "Terror",
  "Music": "Música",
  "Romance": "Romance",
  "Science Fiction": "Ciencia ficción",
  "Thriller": "Thriller",
  "TV Movie": "Película de TV",
  "War": "Bélica",
};

const GENRES: Partial<Record<LanguageName, Record<string, string>>> = { es: GENRES_ES };

export function tGenre(g: string): string {
  return GENRES[lang()]?.[g] ?? g;
}

/* ---- Localized show names ---------------------------------------------- */

/** Las filas tal como vienen → las parejas del mapa. Los dos caminos de
 *  {@link useEsNames} —con total y sin él— acaban aquí, y tenerlo escrito una
 *  vez es lo que evita que uno de los dos se quede con la clave de antes. */
const entries = (rows: { tmdb_id: number; kind: string; name_es: string | null }[]) =>
  rows
    .filter((r) => Boolean(r.name_es))
    .map((r): [string, string] => [`${r.kind}:${r.tmdb_id}`, r.name_es as string]);

/** "medio:tmdb_id" → Spanish title, for every cached title that has one.
 *  Loaded once per session (and only in Spanish); RLS: titles are
 *  authenticated-readable. Errors degrade to an empty map — canonical names
 *  render instead.
 *
 *  La clave lleva el medio porque un id de TMDB solo es único dentro del suyo
 *  (0067): con el número a secas, el título español de una película pisaba el
 *  de la serie del mismo id — y al revés, según cuál llegara última. */
export function useEsNames(): Map<string, string> {
  const { session } = useAuth();
  const { data } = useQuery({
    queryKey: ["esNames"],
    enabled: isEs() && Boolean(session?.user.id),
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<[string, string][]> => {
      /* Paginado, y no por elegancia: PostgREST corta en 1.000 filas y NO lo
         dice. Con las series de la biblioteca ya rondando ese número, el corte
         se llevaba entero el cine — el mapa se llenaba de series y ninguna
         película llegaba, así que el modo Movies salía en español con todos los
         títulos en inglés. `order` es imprescindible: sin él dos páginas pueden
         solapar y dejar huecos, porque PostgREST no promete ningún orden.

         Silent-fail: contra una base anterior a 0046 la columna no existe y los
         nombres canónicos son un respaldo perfectamente digno. */
      // Medido en producción el 25-ago-2026: 1.436 filas con traducción, 96 kB,
      // dos páginas de verdad. Crece con el catálogo cacheado, no con tu
      // biblioteca, así que la forma de esto importa más de lo que su tamaño de
      // hoy sugiere.
      const PAGE = 1000;
      /* El total se pide SOLO en la primera. `count: "exact"` no es gratis —es
         un COUNT sobre el conjunto filtrado—, y pedirlo también en las páginas
         que van en paralelo es pagarlo tantas veces como páginas haya para
         tirar todas las respuestas menos una. */
      const page = (from: number, withCount = false) =>
        supabase
          .from("titles")
          .select("tmdb_id, kind, name_es", withCount ? { count: "exact" } : undefined)
          .not("name_es", "is", null)
          .order("kind")
          .order("tmdb_id")
          .range(from, from + PAGE - 1);

      /* La primera página trae ADEMÁS el total, y con el total se sabe cuántas
         quedan sin preguntarlo. Eso ahorra las dos cosas que costaba encadenar
         páginas hasta ver una vacía:

           · la petición de más — la que solo servía para descubrir que no
             quedaba nada (medida: 88 ms de puro peaje);
           · y sobre todo la ESPERA EN FILA. Las páginas iban una detrás de otra
             porque hasta que no volvía una no se sabía si había otra, así que el
             mapa tardaba la suma de todas (~0,86 s hoy). Nada se bloquea
             esperándolo —los títulos se pintan en su idioma canónico y cambian
             al llegar—, pero ese cambio a la vista es justo lo que se nota, y
             dura lo que tarde el mapa.

         Con el total, la primera manda y el resto van a la vez: el reloj es el
         de la más lenta, no el de la suma, y sigue siendo correcto por muchas
         páginas que haya. */
      const first = await page(0, true);
      if (first.error) return [];

      const rows = [...(first.data ?? [])];
      /* Sin total no se adivina: se vuelve a encadenar hasta la página vacía,
         que es lento pero completo. `count ?? rows.length` parecía razonable y
         era una trampa — daría "no queda nada" ante un total desconocido y
         truncaría en silencio justo lo que este paginado arregla. */
      if (first.count == null) {
        let from = rows.length;
        for (;;) {
          const more = await page(from);
          const got = more.error ? [] : (more.data ?? []);
          if (got.length === 0) break;
          rows.push(...got);
          from += got.length;
        }
        return entries(rows);
      }
      const total = first.count;
      /* Por lo que HA VENIDO, no por lo que se pidió: el tope de filas de
         PostgREST es ajuste suyo, y si sirviera menos de mil, calcular los
         tramos con PAGE dejaría huecos silenciosos — el mismo truncamiento
         invisible que este paginado existe para arreglar. */
      const offsets = restOffsets(total, rows.length);
      if (offsets.length > 0) {
        // La flecha explícita no es adorno: `.map(page)` le pasaría el ÍNDICE
        // como segundo argumento, que aquí es `withCount` — y volvería a pedir
        // el COUNT en todas las páginas menos la primera. Es la misma trampa
        // que el compilador cazó ayer en movieSearchRow.
        const rest = await Promise.all(offsets.map((from) => page(from)));
        for (const r of rest) {
          // Una página caída se salta: medio mapa deja medio catálogo en
          // español, y eso es estrictamente mejor que ninguno.
          if (!r.error) rows.push(...(r.data ?? []));
        }
      }
      return entries(rows);
    },
  });
  return useMemo(() => new Map(data ?? []), [data]);
}

/** Display name for a title given the loaded map (canonical fallback).
 *  `kind` por defecto "tv": lo son las dos docenas de llamadas que ya había. */
export function locName(
  esNames: Map<string, string>,
  tmdbId: number | string | null | undefined,
  fallback: string,
  kind: "tv" | "movie" | "game" = "tv",
): string {
  if (!isEs() || tmdbId == null) return fallback;
  // 'game' se acepta y nunca acierta: name_es lo llena tmdb-proxy (0046) y IGDB
  // no tiene traducciones, así que un juego cae siempre al nombre original. Se
  // admite igualmente para que las listas mezcladas —el muro, el historial—
  // llamen a locName con el kind de la fila sin ramificar antes.
  return esNames.get(`${kind}:${Number(tmdbId)}`) ?? fallback;
}
