// A quién se le manda el resumen del año: a todos los invitados que tengan un año
// que contar (Carlos, 23-dic-2026; hasta entonces salía solo hacia él).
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
export const getsEmail = (d: RecapData): boolean => activeDays(d) >= MIN_DAYS;
