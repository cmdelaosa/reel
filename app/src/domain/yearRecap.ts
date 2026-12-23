import type { Medium } from "@/domain/mediumCopy";

/* El resumen del año, la mitad que decide: qué tarjetas salen, qué personaje te
 * toca y cómo se reparten los números en pantalla. Las cifras vienen hechas de
 * `compute_year_recap` (0108); aquí no se consulta nada.
 *
 * Todo es opcional salvo el año porque hay dos lectores: el dueño, que lo tiene
 * todo, y quien abre un enlace, que tiene lo que el dueño eligió enseñar. Un
 * campo ausente significa «no se enseña», y cada tarjeta se cae sola. */

export interface RecapTitle {
  kind: Medium;
  name: string;
  nameEs?: string | null;
  poster?: string | null;
}
export interface RecapShow extends RecapTitle { episodes?: number; minutes?: number; seasons?: number }
export interface RecapPlay extends RecapTitle { minutes?: number; date?: string; score?: number | null }
export interface RecapVersus extends RecapTitle { score: number; average: number }
export interface RecapGenre { name: string; share: number; episodes?: number; shows: RecapTitle[] }
export interface RecapTotals {
  tvMinutes: number; movieMinutes: number;
  episodes: number; shows: number; movies: number; games: number;
}
export interface RecapImported {
  shows: number; movies: number; games: number;
  since?: number | null;
  genres: Record<Medium, string[]>;
  covers: RecapTitle[];
}
export interface RecapFriends {
  count: number;
  onlyYou: RecapTitle[];
  together: (RecapTitle & { friends: number })[];
}

export interface Recap {
  year: number;
  totals?: RecapTotals;
  /** "MM-DD" → el medio de ese día. */
  days?: Record<string, Medium>;
  months?: number[];
  /** Lunes primero. */
  weekdays?: number[];
  hours?: number[];
  shows?: RecapShow[];
  movies?: RecapPlay[];
  games?: RecapPlay[];
  mostPlayed?: (RecapTitle & { minutes: number }) | null;
  genres?: RecapGenre[];
  ratings?: number;
  versus?: { above?: RecapVersus | null; below?: RecapVersus | null };
  imported?: RecapImported;
  friends?: RecapFriends;
}

export type ShareOption = "titles" | "amounts" | "ratings" | "days" | "schedule";
export type ShareOptions = Record<ShareOption, boolean>;
/* Los horarios nacen apagados: el día de la semana y la hora a la que alguien
   está en casa no es lo mismo que qué series le gustan. */
export const DEFAULT_SHARE: ShareOptions = { titles: true, amounts: true, ratings: true, days: true, schedule: false };

// ── Personaje ───────────────────────────────────────────────────────────────

export type PersonaKey =
  | "talk" | "reality" | "documentary" | "animation" | "crime" | "scifi" | "action" | "comedy" | "drama"
  | "remote" | "seat" | "game";
export interface Persona { key: PersonaKey; genre?: RecapGenre }

/* El orden es la regla: comedia y drama son las etiquetas que TMDB le pone a casi
   todo, así que se miran las últimas y piden más. Un año con un 44 % de
   entrevistas y un 84 % de «comedia» es un año de entrevistas. */
const BY_GENRE: readonly [PersonaKey, readonly string[], number][] = [
  ["talk", ["Talk"], 0.3],
  ["reality", ["Reality"], 0.3],
  ["documentary", ["Documentary"], 0.3],
  ["animation", ["Animation"], 0.35],
  ["crime", ["Crime", "Mystery"], 0.35],
  ["scifi", ["Sci-Fi & Fantasy"], 0.4],
  ["action", ["Action & Adventure"], 0.4],
  ["comedy", ["Comedy"], 0.5],
  ["drama", ["Drama"], 0.5],
];

export function personaOf(r: Recap): Persona | null {
  // Sin el campo no es «no hay géneros», es «no se enseñan»: decir otro
  // personaje en su lugar sería mentir sobre su dueño.
  if (!r.genres) return null;
  const genres = r.genres;
  if (genres.length > 0) {
    for (const [key, names, min] of BY_GENRE) {
      const genre = genres.find((g) => names.includes(g.name) && g.share >= min);
      if (genre) return { key, genre };
    }
    return { key: "remote" };
  }
  if ((r.totals?.movies ?? 0) >= 5) return { key: "seat" };
  if ((r.totals?.games ?? 0) >= 3) return { key: "game" };
  return null;
}

// ── Tarjetas ────────────────────────────────────────────────────────────────

export type CardKey =
  | "cover" | "short" | "imported" | "hours" | "frames" | "shows" | "movies" | "games"
  | "rhythm" | "versus" | "friends" | "persona" | "final";

/** Días distintos con algo para que haya un año que contar. */
export const FULL_YEAR_DAYS = 8;
/** Por debajo de esto «importaste 3 series» no es un perfil. */
export const MIN_IMPORTED = 10;

export const activeDays = (r: Recap): number => Object.keys(r.days ?? {}).length;
export const importedCount = (r: Recap): number =>
  r.imported ? r.imported.shows + r.imported.movies + r.imported.games : 0;

export function cardsOf(r: Recap): CardKey[] {
  const imported = importedCount(r) >= MIN_IMPORTED;
  if (activeDays(r) < FULL_YEAR_DAYS) return imported ? ["short", "imported"] : ["short"];
  const t = r.totals;
  const cards: [CardKey, boolean][] = [
    ["cover", true],
    ["imported", imported],
    ["hours", t != null && t.tvMinutes + t.movieMinutes >= 60],
    ["frames", true],
    ["shows", (r.shows?.length ?? 0) > 0],
    ["movies", (r.movies?.length ?? 0) > 0],
    ["games", (r.games?.length ?? 0) > 0 || r.mostPlayed != null],
    // No el total: lo marcado de golpe cuenta como visto y no dice qué día.
    ["rhythm", (r.weekdays ?? []).reduce((a, b) => a + b, 0) >= 10],
    ["versus", r.versus?.above != null || r.versus?.below != null],
    ["friends", (r.friends?.count ?? 0) > 0 && (r.friends!.onlyYou.length > 0 || r.friends!.together.length > 0)],
    ["persona", personaOf(r) != null],
    ["final", true],
  ];
  return cards.filter(([, on]) => on).map(([k]) => k);
}

// ── Cuentas para pintar ─────────────────────────────────────────────────────

export interface YearCell { month: number; day: number; medium: Medium | null }

/** El año, fila a fila: doce meses con los días que tiene cada uno. */
export function yearCells(year: number, days: Record<string, Medium> = {}): YearCell[][] {
  return Array.from({ length: 12 }, (_, m) =>
    Array.from({ length: new Date(Date.UTC(year, m + 1, 0)).getUTCDate() }, (_, d) => ({
      month: m,
      day: d + 1,
      medium: days[`${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`] ?? null,
    })),
  );
}

export const daysInYear = (year: number): number => (new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365);

export const peak = (counts: readonly number[]): number => counts.indexOf(Math.max(...counts));
export const valley = (counts: readonly number[]): number => counts.indexOf(Math.min(...counts));

/** Las cuatro horas seguidas con más actividad, dando la vuelta a medianoche. */
export function busiestWindow(hours: readonly number[]): { from: number; share: number; total: number } | null {
  const total = hours.reduce((a, b) => a + b, 0);
  if (hours.length !== 24 || total === 0) return null;
  let from = 0, best = -1;
  for (let h = 0; h < 24; h++) {
    const n = [0, 1, 2, 3].reduce((a, i) => a + hours[(h + i) % 24], 0);
    if (n > best) { best = n; from = h; }
  }
  return { from, share: best / total, total };
}

/** Los días enteros que caben en unas horas, dicho como se diría: «casi 3». */
export function wholeDays(minutes: number): { n: number; how: "almost" | "exact" | "over" } | null {
  const days = minutes / 1440;
  if (days < 0.9) return null;
  const up = Math.ceil(days);
  if (up - days < 0.02) return { n: up, how: "exact" };
  if (up - days <= 0.25) return { n: up, how: "almost" };
  const n = Math.floor(days);
  return n === 0 ? { n: 1, how: "almost" } : { n, how: days - n < 0.02 ? "exact" : "over" };
}

/** El patio de butacas: filas cada vez más anchas y, encendidas, las del centro
 *  de delante. Con muchas, cada butaca es un uno por ciento. */
export function seatRows(total: number, lit: number): { rows: boolean[][]; percent: boolean } {
  const percent = total > 120;
  const n = percent ? 100 : total;
  const on = percent ? Math.round((lit / total) * 100) : lit;
  const count = n <= 12 ? 2 : n <= 40 ? 4 : n <= 80 ? 6 : 7;
  const weights = Array.from({ length: count }, (_, i) => 1 + (i * 1.1) / count);
  const sum = weights.reduce((a, b) => a + b, 0);
  const sizes = weights.map((w) => Math.floor((w / sum) * n));
  for (let i = count - 1, left = n - sizes.reduce((a, b) => a + b, 0); left > 0; left--, i = (i || count) - 1) sizes[i]++;
  const order = sizes
    .flatMap((size, r) => Array.from({ length: size }, (_, c) => ({ r, c, d: r + Math.abs(c - (size - 1) / 2) * 0.42 })))
    .sort((a, b) => a.d - b.d || a.r - b.r || a.c - b.c)
    .slice(0, on);
  const rows = sizes.map((size) => Array<boolean>(size).fill(false));
  for (const { r, c } of order) rows[r][c] = true;
  return { rows, percent };
}
