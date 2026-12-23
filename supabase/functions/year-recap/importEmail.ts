// El correo de quien solo se mudó: importó su historial y no ha marcado casi nada
// después. No hay año que contar, así que habla de lo que trajo y de nada más.
//
// Las carátulas son imágenes remotas y muchos lectores las bloquean: cada una lleva
// su nombre debajo, y sin ellas el correo se sigue entendiendo.

import { button, type Email, escapeHtml, FONT, frame, h1, type Kind, type RecapData, small, TEXT } from "./email.ts";
import type { Lang } from "./recipients.ts";

// Géneros de series y cine de TMDB, como se dicen dentro de una frase. El que no
// esté (los de juegos de IGDB) no se nombra.
const GENRE: Record<string, readonly [es: string, en: string]> = {
  "Action & Adventure": ["acción", "action"], "Sci-Fi & Fantasy": ["ciencia ficción", "sci-fi"],
  "War & Politics": ["guerra y política", "war and politics"], Talk: ["entrevistas", "talk shows"],
  Reality: ["telerrealidad", "reality TV"], Kids: ["programas infantiles", "kids' shows"],
  Animation: ["animación", "animation"], Comedy: ["comedia", "comedy"], Crime: ["crimen", "crime"],
  Documentary: ["documentales", "documentaries"], Drama: ["drama", "drama"], Mystery: ["misterio", "mystery"],
  Western: ["wéstern", "westerns"], Soap: ["telenovelas", "soaps"], News: ["noticias", "news"],
  Action: ["acción", "action"], Adventure: ["aventuras", "adventure"], Fantasy: ["fantasía", "fantasy"],
  History: ["historia", "history"], Horror: ["terror", "horror"], Music: ["música", "music"],
  Romance: ["romance", "romance"], "Science Fiction": ["ciencia ficción", "sci-fi"],
  Thriller: ["suspense", "thrillers"], War: ["guerra", "war"],
};

const COPY = {
  es: {
    noun: { tv: ["series", "importadas"], movie: ["películas", "importadas"], game: ["juegos", "importados"] },
    best: { tv: "Las que mejor puntuaste", movie: "Las que mejor puntuaste", game: "Los que mejor puntuaste" },
    some: { tv: "Algunas de ellas", movie: "Algunas de ellas", game: "Algunos de ellos" },
    subject: (n: number, what: string) => `Te mudaste a Reel con ${n} ${what}`,
    title: (y: number) => `En ${y} te mudaste a Reel`,
    body: (g: string) => `Con lo que trajiste ya se ve lo que te gusta${g && `: sobre todo ${g}`}.`,
    cta: "Ver mi perfil",
    next: (y: number) => `Marca lo que veas en ${y + 1} y en enero de ${y + 2} tendrás tu resumen del año.`,
  },
  en: {
    noun: { tv: ["shows", "imported"], movie: ["films", "imported"], game: ["games", "imported"] },
    best: { tv: "The ones you rated highest", movie: "The ones you rated highest", game: "The ones you rated highest" },
    some: { tv: "Some of them", movie: "Some of them", game: "Some of them" },
    subject: (n: number, what: string) => `You moved to Reel with ${n} ${what}`,
    title: (y: number) => `In ${y} you moved to Reel`,
    body: (g: string) => `What you brought already shows what you like${g && `: mostly ${g}`}.`,
    cta: "See my profile",
    next: (y: number) => `Mark what you watch in ${y + 1} and you'll get your yearly recap in January ${y + 2}.`,
  },
};
const ACCENT: Record<Kind, string> = { tv: "#ff6a5c", movie: "#35c5d9", game: "#8b7cff" };

function listOf(items: readonly string[], lang: Lang): string {
  if (items.length < 2) return items.join("");
  const last = items[items.length - 1];
  const and = lang === "en" ? "and" : /^h?i(?!e)/i.test(last) ? "e" : "y";
  return `${items.slice(0, -1).join(", ")} ${and} ${last}`;
}

const coverUrl = (kind: Kind, poster: string) =>
  kind === "game"
    ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${poster}.jpg`
    : `https://image.tmdb.org/t/p/w342${poster}`;

/** De qué trajo más: el correo habla de eso y no reparte la atención. */
export function leadOf(im: NonNullable<RecapData["imported"]>) {
  const counts: [Kind, number][] = [["tv", im.shows], ["movie", im.movies], ["game", im.games]];
  const [kind, n] = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { kind, n, covers: im.covers.filter((c) => c.kind === kind && c.poster).slice(0, 4) };
}

// Cuatro en fila, y de dos en dos en el móvil. Quien no lea la regla las ve
// pequeñas pero enteras: los anchos van en porcentaje.
const STYLE = `<style>@media (max-width:480px){.in{padding:28px 20px!important}.cs{width:100%!important}
.cs,.cs tbody,.cs tr{display:block!important}
.c{display:inline-block!important;width:50%!important;box-sizing:border-box;padding:0 6px 16px 0!important}
.r{padding:0 0 16px 6px!important}}</style>`;

/** `rated`: todas esas carátulas tienen nota suya. Sin eso no se puede decir que
 *  sean las que mejor puntuó. */
export function importEmail(d: RecapData, lang: Lang, appUrl: string, rated: boolean): Email {
  const c = COPY[lang], t = TEXT[lang], im = d.imported!;
  const { kind, n, covers } = leadOf(im);
  const [what, done] = c.noun[kind];
  const url = `${appUrl}/recap/${d.year}`;
  const stop = `${url}?email=off`;
  const genres = im.genres[kind].map((g) => GENRE[g]?.[lang === "es" ? 0 : 1]).filter((g) => g != null);
  const body = c.body(listOf([...new Set(genres)], lang));
  const label = rated ? c.best[kind] : c.some[kind];
  const name = (x: (typeof covers)[number]) => (lang === "es" && x.nameEs) || x.name;
  // Con cuatro cifras, a 104 no cabe en un móvil de 360.
  const size = n < 1000 ? 104 : 76;
  // El hueco se reparte para que la primera y la última lleguen a los bordes.
  const side = 12 / covers.length;
  const cells = covers.map((x, i) =>
    `<td class="c${i % 2 ? " r" : ""}" valign="top" style="padding:0 ${(covers.length - 1 - i) * side}px 0 ${i * side}px"><img src="${escapeHtml(coverUrl(x.kind, x.poster!))}" alt="" width="118" style="display:block;width:100%;height:auto;border-radius:7px;background:#20232b"><div style="padding-top:8px;font-size:14px;line-height:1.3;color:#eef1f7;${FONT}">${escapeHtml(name(x))}</div></td>`
  ).join("");
  const html = frame(lang, STYLE, `${h1(c.title(d.year))}
<p style="margin:0 0 26px;font-size:17px;line-height:1.45;color:#9aa4b8">${escapeHtml(body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="font-size:${size}px;line-height:88px;font-weight:900;letter-spacing:-${size === 104 ? 6 : 4}px;color:${ACCENT[kind]};${FONT}">${n}</td><td valign="bottom" style="padding:0 0 6px 20px;font-size:18px;line-height:1.2;font-weight:700;color:#eef1f7;${FONT}">${what}<br>${done}</td></tr></table>
${covers.length ? `<p style="margin:26px 0 12px;font-size:15px;color:#9aa4b8">${escapeHtml(label)}</p>
<table class="cs" role="presentation" width="${covers.length * 25}%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed"><tr>${cells}</tr></table>` : ""}
${button(url, c.cta)}
${small(c.next(d.year))}`, stop);
  const list = covers.length ? ` ${label}: ${listOf(covers.map(name), lang)}.` : "";
  const text = `${c.title(d.year)}\n\n${body}\n\n${n} ${what} ${done}.${list}\n\n${c.cta}: ${url}\n\n${c.next(d.year)}\n\n${t.once} ${t.stop}: ${stop}\n`;
  return { subject: c.subject(n, what), html, text };
}
