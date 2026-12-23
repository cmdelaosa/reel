// Qué correo del resumen del año le toca a cada invitado (Carlos, 23-dic-2026):
// el de su año a quien tiene un año que contar, el de lo que trajo a quien solo se
// mudó, y ninguno a los demás.
//
// Es una regla escrita aquí y no un parámetro: `/send` no acepta destinatarios.

import type { RecapData } from "./email.ts";

export type Lang = "en" | "es";

/** El grupo habla español. El servidor no sabe el idioma de cada uno: vive en los
 *  ajustes del navegador, y el país del perfil no lo dice. */
export const LANG: Lang = "es";

/** La misma cifra que FULL_YEAR_DAYS en app/src/domain/yearRecap.ts. Con menos
 *  días la página cuenta la versión corta, y un correo que dice «tu año ya está
 *  montado» sobre una cuadrícula apagada sería mentira. */
export const MIN_DAYS = 8;

export const activeDays = (d: RecapData): number => Object.keys(d.days ?? {}).length;

/** Y la misma que MIN_IMPORTED allí: con menos, lo que trajo no es un perfil. */
export const MIN_IMPORTED = 10;

/** `joined`: si la cuenta es de ese año. El correo de lo importado dice «en 2026 te
 *  mudaste a Reel», y quien ya estaba e importó algo más no se mudó. */
export function mailFor(d: RecapData, joined: boolean): "year" | "import" | null {
  if (activeDays(d) >= MIN_DAYS) return "year";
  const im = d.imported;
  return joined && im && im.shows + im.movies + im.games >= MIN_IMPORTED ? "import" : null;
}
