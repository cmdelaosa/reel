import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AuthProvider } from "@/features/auth/AuthProvider";
import InvitePage from "@/features/auth/InvitePage";
import LoginPage from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { RequireInvited } from "@/features/auth/RequireInvited";
import { RequireOnboarded } from "@/features/auth/RequireOnboarded";
import WelcomePage from "@/features/auth/WelcomePage";
import { LandingGate } from "@/features/landing/LandingGate";
import PrivacyPage from "@/features/legal/PrivacyPage";
import TermsPage from "@/features/legal/TermsPage";
import CalendarPage from "@/features/calendar/CalendarPage";
import ExplorePage from "@/features/explore/ExplorePage";
import CollectionPage from "@/features/explore/CollectionPage";
import ExportPage from "@/features/export/ExportPage";
import HistoryPage from "@/features/history/HistoryPage";
import ImportPage from "@/features/import/ImportPage";
import KitPage from "@/features/kit/KitPage";
import MoviesPage from "@/features/movies/MoviesPage";
import MoviesTonightPage from "@/features/movies/MoviesTonightPage";
import MovieReleasesPage from "@/features/movies/MovieReleasesPage";
import MoviesExplorePage from "@/features/movies/MoviesExplorePage";
import GamesPage from "@/features/games/GamesPage";
import GamesTonightPage from "@/features/games/GamesTonightPage";
import GameReleasesPage from "@/features/games/GameReleasesPage";
import GamesExplorePage from "@/features/games/GamesExplorePage";
import SteamPage from "@/features/games/SteamPage";
import NintendoPage from "@/features/games/NintendoPage";
import ShowsPage from "@/features/shows/ShowsPage";
import FriendPage from "@/features/social/FriendPage";
import FriendsPage from "@/features/social/FriendsPage";
import StatsPage from "@/features/social/StatsPage";
import PersonPage from "@/features/social/PersonPage";
import TastePage from "@/features/social/TastePage";
import TonightPage from "@/features/tonight/TonightPage";
import YouPage from "@/features/you/YouPage";
import RatingsPage from "@/features/you/RatingsPage";
import RecapPage from "@/features/recap/RecapPage";
import SharedRecapPage from "@/features/recap/SharedRecapPage";
import { Shell } from "@/ui/shell/Shell";
import { StartRedirect } from "@/ui/shell/StartRedirect";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { flashQueryError } from "@/ui/shell/queryErrorStore";
import {
  lastKnownUser,
  restoreMetadataCache,
  restoreUserCache,
  watchMetadataCache,
  watchUserCache,
} from "@/lib/queryPersistence";
import "@/styles/index.css";
import "@/lib/settings"; // applies persisted theme/accent/density to <html> on boot

const queryClient = new QueryClient({
  // A failed query used to render as an empty state / eternal skeleton with no
  // signal. Surface a transient toast once retries are exhausted so it's visible.
  queryCache: new QueryCache({ onError: () => flashQueryError() }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        // Don't retry auth/permission errors; back off on the rest (max 2).
        const code = (error as { code?: string } | null)?.code;
        if (code && ["PGRST301", "42501", "PGRST116"].includes(code)) return false;
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: 0 },
  },
});

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/kit", element: <KitPage /> }, // living style guide — public, static
  // Public legal pages — must stay outside the auth gate so signed-out visitors
  // (and Google's OAuth brand-verification reviewer) can reach them.
  { path: "/privacy", element: <PrivacyPage /> },
  { path: "/terms", element: <TermsPage /> },
  // El resumen del año de quien haya creado un enlace. Pública: la ve gente sin
  // cuenta. El Worker le pone delante el título y la imagen (worker/recapShare).
  { path: "/r/:token", element: <SharedRecapPage /> },
  // El tuyo. Fuera del Shell porque ocupa la pantalla entera.
  {
    path: "/recap/:year",
    element: (
      <RequireAuth>
        <RequireInvited>
          <RecapPage />
        </RequireInvited>
      </RequireAuth>
    ),
  },
  {
    path: "/invite",
    element: (
      <RequireAuth>
        <InvitePage />
      </RequireAuth>
    ),
  },
  {
    path: "/welcome",
    element: (
      <RequireAuth>
        <RequireInvited>
          <WelcomePage />
        </RequireInvited>
      </RequireAuth>
    ),
  },
  {
    path: "/",
    // LandingGate replaces RequireAuth here only: signed-out visitors see the
    // public landing at "/", while deep links still bounce to /login.
    element: (
      <LandingGate>
        <RequireInvited>
          <RequireOnboarded>
            <ErrorBoundary>
              <Shell />
            </ErrorBoundary>
          </RequireOnboarded>
        </RequireInvited>
      </LandingGate>
    ),
    children: [
      // La pantalla de inicio la elige el usuario en Ajustes; StartRedirect la
      // lee y redirige (antes esto era un Navigate fijo a /tonight).
      { index: true, element: <StartRedirect /> },
      { path: "tonight", element: <TonightPage /> },
      { path: "shows", element: <ShowsPage /> },
      // El cine cuelga de /movies — el prefijo que lib/medium reconoce para que
      // un enlace compartido aterrice ya en su modo y con su acento. De momento
      // solo la biblioteca: Tonight, Releases y Explore de películas llegan en
      // su propia rama, y una ruta vacía no se publica.
      /* El cine, con la misma planta que las series: una portada, un
         calendario, la biblioteca y explorar.

         `/movies` a secas redirige a la portada en vez de ser la biblioteca,
         que es lo que era mientras fue la única pantalla. Dos motivos: deja el
         prefijo del modo (lib/medium) sin pantalla propia, como `/` en series,
         y evita que la pestaña de la biblioteca se encienda en las otras tres
         — un NavLink a "/movies" casa también con "/movies/tonight". */
      { path: "movies", element: <Navigate to="/movies/tonight" replace /> },
      { path: "movies/tonight", element: <MoviesTonightPage /> },
      { path: "movies/releases", element: <MovieReleasesPage /> },
      { path: "movies/watchlist", element: <MoviesPage /> },
      { path: "movies/explore", element: <MoviesExplorePage /> },

      /* Los juegos cuelgan de /games, el otro prefijo que lib/medium reconoce,
         y con la misma planta que el cine: una portada, la biblioteca, un
         calendario y explorar. `/games` a secas redirige a la portada, que ya
         no es la biblioteca — deja el prefijo del modo sin pantalla propia y
         evita que la pestaña de la biblioteca se encienda en las otras.

         La biblioteca vive en `/games/backlog` y no en `/games/library` porque
         la pestaña que lleva a ella se llama Pendientes y abre en ese cubo:
         la ruta, la pestaña y el chip dicen los tres la misma palabra. */
      { path: "games", element: <Navigate to="/games/tonight" replace /> },
      { path: "games/tonight", element: <GamesTonightPage /> },
      { path: "games/releases", element: <GameReleasesPage /> },
      { path: "games/backlog", element: <GamesPage /> },
      // La URL de antes de que la biblioteca tuviera nombre propio, viva como
      // redirección para que un enlace guardado siga llegando (igual que
      // /friends/kpis).
      { path: "games/library", element: <Navigate to="/games/backlog" replace /> },
      { path: "games/explore", element: <GamesExplorePage /> },
      /* La vuelta del login de Steam aterriza aquí con ?steam=… — es una URL
         que escribe la edge function a partir del secreto APP_URL, así que la
         ruta no puede moverse sin mover también lo que se escribe allí (0076). */
      { path: "games/steam", element: <SteamPage /> },
      /* Nintendo no tiene vuelta de login que aterrizar (0104): lo único que se
         escribe aquí es un código de amigo, así que esta ruta no la conoce
         ninguna edge function y se puede mover sin romper nada. */
      { path: "games/nintendo", element: <NintendoPage /> },
      { path: "explore", element: <ExplorePage /> },
      { path: "collection/:slug", element: <CollectionPage /> },
      { path: "calendar", element: <CalendarPage /> },
      { path: "history", element: <HistoryPage /> },
      { path: "you", element: <YouPage /> },
      /* Tus notas, una pantalla por medio, colgando del perfil: son tuyas y no
         del modo en el que estés, así que abrirlas no cambia el acento ni las
         pestañas de la barra (lib/medium, `mediumOfPath`) — igual que /history
         o /friends.

         ⚠️ Las tres rutas están escritas también en domain/ratingsList, que es
         de donde las leen las tarjetas del perfil y el conmutador de la propia
         pantalla. Se tocan juntas: no hay ruta comodín, así que renombrar una
         aquí y no allí deja la pantalla en blanco bajo la barra.

         El medio va en el elemento y no en un `:medium`, para que una URL
         inventada no llegue a la pantalla con un medio que no existe. */
      { path: "you/ratings/shows", element: <RatingsPage medium="tv" /> },
      { path: "you/ratings/movies", element: <RatingsPage medium="movie" /> },
      { path: "you/ratings/games", element: <RatingsPage medium="game" /> },
      // Sin medio no hay lista que enseñar: al perfil, que es donde están las
      // tres puertas.
      { path: "you/ratings", element: <Navigate to="/you" replace /> },
      { path: "friends", element: <FriendsPage /> },
      { path: "friends/taste", element: <TastePage /> },
      { path: "friends/stats", element: <StatsPage /> },
      // Old URL, kept as a redirect so shared/bookmarked links keep working.
      { path: "friends/kpis", element: <Navigate to="/friends/stats" replace /> },
      { path: "friend/:id", element: <FriendPage /> },
      { path: "person/:id", element: <PersonPage /> },
      { path: "import", element: <ImportPage /> },
      { path: "settings/import", element: <ImportPage /> },
      { path: "export", element: <ExportPage /> },
    ],
  },
]);

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root not found");
}

async function start() {
  // Hydrate durable metadata before mounting so a refresh paints from cache
  // instead of briefly entering the loading state and starting duplicate I/O.
  //
  // Y con ellos la biblioteca de la cuenta que entró la última en este aparato,
  // que es la consulta que decide cuándo aparece la primera carátula. Se hidrata
  // AQUÍ y no cuando la sesión está confirmada porque para entonces la pantalla
  // ya lleva un rato en blanco: `AuthProvider` comprueba después contra la
  // sesión de verdad y lo tira si no era esa cuenta (ver queryPersistence).
  await Promise.all([
    restoreMetadataCache(queryClient),
    restoreUserCache(queryClient, lastKnownUser()),
  ]);
  watchMetadataCache(queryClient);
  watchUserCache(queryClient);
  createRoot(rootElement!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start();
