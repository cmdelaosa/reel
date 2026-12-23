import type { CardKey, PersonaKey, RecapTitle } from "@/domain/yearRecap";
import { dateLocale, isEs, t, tGenre, tv } from "@/lib/i18n";
import type { Medium } from "@/domain/mediumCopy";

/* Las palabras y los números del resumen. En inglés se fija "en" en vez del
   idioma del navegador: aquí las fechas van DENTRO de frases. */

export interface Who { name: string; handle: string }

/** El color de fondo de cada tarjeta; sin entrada, la oscura. */
export const CARD_TINT: Partial<Record<CardKey, Medium>> = { shows: "tv", movies: "movie", games: "game", persona: "tv" };
/** Lo que habla de otras personas no se comparte. */
export const PRIVATE_CARDS: ReadonlySet<CardKey> = new Set(["friends"]);

const locale = () => dateLocale() ?? "en";

export const titleName = (x: RecapTitle): string => (isEs() && x.nameEs) || x.name;

// `useGrouping: "always"` porque el español no agrupa los cuatro dígitos: «1351».
export const num = (n: number, decimals = 0): string =>
  n.toLocaleString(locale(), { maximumFractionDigits: decimals, useGrouping: "always" } as unknown as Intl.NumberFormatOptions);

export const hoursOf = (minutes: number): number => Math.round(minutes / 60);

export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return [h > 0 && `${num(h)} h`, (m > 0 || h === 0) && `${m} min`].filter(Boolean).join(" ");
}

export const dayMonth = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale(), { day: "numeric", month: "long", timeZone: "UTC" });

export const monthName = (m: number, style: "long" | "narrow" = "long"): string =>
  new Date(Date.UTC(2026, m, 1)).toLocaleDateString(locale(), { month: style, timeZone: "UTC" });

/** Lunes = 0. El 5 de enero de 2026 fue lunes. */
export const weekdayName = (d: number, style: "long" | "narrow" = "long"): string =>
  new Date(Date.UTC(2026, 0, 5 + d)).toLocaleDateString(locale(), { weekday: style, timeZone: "UTC" });

export const clock = (h: number): string => `${h % 24}:00`;
export const capital = (s: string): string => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);
export const lower = (s: string): string => s.toLocaleLowerCase(locale());
/** En inglés los géneros van dentro de la frase igual que en español: en minúscula. */
// En inglés «Talk» y «Reality» son nombres de sección, no de género: sueltos en
// una frase («41 episodes were talk») no se entienden.
const EN_GENRE: Record<string, string> = { Talk: "talk shows", Reality: "reality TV" };
export const genreName = (g: string): string => (!isEs() && EN_GENRE[g]) || lower(tGenre(g));

/** «a, b y c», con la «e» del español delante de i-. */
export function listOf(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  const last = items[items.length - 1];
  const and = !isEs() ? "and" : /^h?i(?!e)/i.test(last) ? "e" : "y";
  return `${items.slice(0, -1).join(", ")} ${and} ${last}`;
}

const WORDS = {
  en: ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"],
  es: ["Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"],
};
/** Para empezar un titular: con letra hasta diez. El «una» español no molesta
 *  a los juegos porque el singular tiene siempre su propia frase. */
export const word = (n: number): string => WORDS[isEs() ? "es" : "en"][n - 1] ?? num(n);

/** Una frase con su singular aparte; `{n}` es el número y `{N}` el número en letra. */
export const plural = (n: number, one: string, many: string, vars: Record<string, string | number> = {}): string =>
  tv(n === 1 ? one : many, { n: num(n), N: word(n), ...vars });

export const mediumNoun = (k: Medium, n: number): string =>
  k === "tv" ? t(n === 1 ? "recap: show" : "recap: shows")
    : k === "movie" ? t(n === 1 ? "recap: film" : "recap: films")
      : t(n === 1 ? "recap: game" : "recap: games");

const PERSONA: Record<PersonaKey, readonly [name: string, blurb: string]> = {
  talk: ["Studio audience", "People chatting on a sofa. There is always room for one more interview."],
  reality: ["Couch judge", "Someone always goes home, and it is never who it should be."],
  documentary: ["On a fact-finding mission", "Every episode ends with something to tell at dinner."],
  animation: ["Drawn that way", "Flesh-and-blood actors are overrated."],
  crime: ["Couch detective", "The culprit was clear by minute ten."],
  scifi: ["From another planet", "Less and less happens here on Earth."],
  action: ["Stunt double", "If nothing blows up, was it even an episode?"],
  comedy: ["Easy laugh", "The rest of the day is serious enough."],
  drama: ["Lump in the throat", "Tissues within reach, just in case."],
  remote: ["Restless remote", "A bit of everything: no single genre wins."],
  seat: ["Regular seat", "A year of films, not of seasons."],
  game: ["One more game", "The sofa was for playing."],
};
export const personaName = (k: PersonaKey): string => t(PERSONA[k][0]);
export const personaBlurb = (k: PersonaKey): string => t(PERSONA[k][1]);
