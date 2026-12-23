// El correo del resumen del año: puro, para poder probarlo (index.ts hace
// Deno.serve al importarse).
//
// La cuadrícula es una TABLA y no un SVG porque Gmail quita los SVG; con tablas y
// `bgcolor` se ve en todos. Pesa menos de 30 kB, lejos de los 102 en los que Gmail
// corta el mensaje.

import type { Lang } from "./recipients.ts";

export type Kind = "tv" | "movie" | "game";
export interface RecapData {
  year: number;
  totals: { tvMinutes: number; movieMinutes: number; episodes: number; movies: number; games: number };
  days: Record<string, Kind>;
  imported?: {
    shows: number; movies: number; games: number;
    genres: Record<Kind, string[]>;
    covers: { kind: Kind; name: string; nameEs?: string | null; poster: string | null }[];
  };
}

const COLOR = { tv: "#ff6a5c", movie: "#35c5d9", game: "#8b7cff" };
const OFF = "#20232b";

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const TEXT = {
  es: {
    subject: (y: number, what: string) => `Tu ${y} en Reel${what && `: ${what}`}`,
    title: (y: number) => `Tu ${y} ya está montado`,
    body: "Hemos juntado las series, las películas y los juegos de tu año. Se ve en un minuto.",
    cta: "Ver mi resumen",
    privacy: "Solo lo ves tú. Al final puedes crear un enlace para quien quieras, aunque no tenga Reel.",
    once: "Este correo llega una vez al año.",
    stop: "No quiero recibirlo",
    hours: (n: number) => (n === 1 ? "1 hora" : `${n} horas`),
    episodes: (n: number) => (n === 1 ? "1 episodio" : `${n} episodios`),
    movies: (n: number) => (n === 1 ? "1 película" : `${n} películas`),
    games: (n: number) => (n === 1 ? "1 juego" : `${n} juegos`),
    and: " y ",
    months: "EFMAMJJASOND",
  },
  en: {
    subject: (y: number, what: string) => `Your ${y} on Reel${what && `: ${what}`}`,
    title: (y: number) => `Your ${y} is in the can`,
    body: "We've put together the series, films and games of your year. It takes a minute to watch.",
    cta: "Watch my recap",
    privacy: "Only you can see it. At the end you can create a link for anyone, even without Reel.",
    once: "This email arrives once a year.",
    stop: "Don't send it to me",
    hours: (n: number) => (n === 1 ? "1 hour" : `${n} hours`),
    episodes: (n: number) => (n === 1 ? "1 episode" : `${n} episodes`),
    movies: (n: number) => (n === 1 ? "1 film" : `${n} films`),
    games: (n: number) => (n === 1 ? "1 game" : `${n} games`),
    and: " and ",
    months: "JFMAMJJASOND",
  },
};

/** Lo dos primero que haya: «69 horas y 94 episodios». */
function headline(d: RecapData, lang: Lang): string {
  const c = TEXT[lang];
  const hours = Math.round((d.totals.tvMinutes + d.totals.movieMinutes) / 60);
  const parts: [number, (n: number) => string][] = [
    [hours, c.hours], [d.totals.episodes, c.episodes], [d.totals.movies, c.movies], [d.totals.games, c.games],
  ];
  return parts.filter(([n]) => n > 0).slice(0, 2).map(([n, f]) => f(n)).join(c.and);
}

function grid(d: RecapData, lang: Lang): string {
  const rows = Array.from({ length: 12 }, (_, m) => {
    const last = new Date(Date.UTC(d.year, m + 1, 0)).getUTCDate();
    const cells = Array.from({ length: 31 }, (_, i) => {
      if (i >= last) return "<td></td>";
      const k = d.days[`${String(m + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`];
      return `<td height="20" bgcolor="${k ? COLOR[k] : OFF}" style="border-radius:2px"></td>`;
    }).join("");
    return `<tr><td width="14" style="font:600 10px Arial,sans-serif;color:#9aa4b8">${TEXT[lang].months[m]}</td>${cells}</tr>`;
  }).join(`<tr><td colspan="32" height="3"></td></tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="2" border="0" style="table-layout:fixed;font-size:0;line-height:0">${rows}</table>`;
}

export interface Email { subject: string; html: string; text: string }

// ── Lo que comparten los dos correos (el otro, en importEmail.ts) ──
export const FONT = "font-family:Inter,Helvetica,Arial,sans-serif";

export function frame(lang: Lang, style: string, inner: string, stop: string): string {
  const c = TEXT[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark">${style}</head>
<body style="margin:0;background:#e9ecf2;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e9ecf2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:576px" bgcolor="#0b0d12"><tr><td class="in" style="padding:36px 32px;color:#eef1f7;${FONT}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td width="32" height="32" align="center" bgcolor="#ff6a5c" style="border-radius:8px;font-size:13px;line-height:32px;color:#241009">&#9654;&#xFE0E;</td><td style="padding-left:11px;font-size:18px;font-weight:700;color:#eef1f7;${FONT}">Reel</td></tr></table>
${inner}
</td></tr></table>
<p style="margin:18px 0 0;font-size:14px;line-height:1.5;color:#4a5366;${FONT}">${escapeHtml(c.once)} <a href="${escapeHtml(stop)}" style="color:#131826">${escapeHtml(c.stop)}</a></p>
</td></tr></table></body></html>`;
}
export const h1 = (s: string) =>
  `<h1 style="margin:0 0 16px;font-size:40px;line-height:1.05;letter-spacing:-1.5px;font-weight:800;color:#eef1f7">${escapeHtml(s)}</h1>`;
export const button = (url: string, label: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 24px"><tr><td align="center" bgcolor="#ff6a5c" style="border-radius:28px"><a href="${escapeHtml(url)}" style="display:block;padding:17px 24px;font-size:18px;font-weight:700;color:#241009;text-decoration:none;${FONT}">${escapeHtml(label)}</a></td></tr></table>`;
export const small = (s: string) => `<p style="margin:0;font-size:15px;line-height:1.45;color:#9aa4b8">${escapeHtml(s)}</p>`;

export function recapEmail(d: RecapData, lang: Lang, appUrl: string): Email {
  const c = TEXT[lang];
  const url = `${appUrl}/recap/${d.year}`;
  const stop = `${url}?email=off`;
  const html = frame(lang, "", `${h1(c.title(d.year))}
<p style="margin:0 0 26px;font-size:17px;line-height:1.45;color:#9aa4b8">${escapeHtml(c.body)}</p>
${grid(d, lang)}
${button(url, c.cta)}
${small(c.privacy)}`, stop);
  const text = `${c.title(d.year)}\n\n${c.body}\n\n${c.cta}: ${url}\n\n${c.privacy}\n\n${c.once} ${c.stop}: ${stop}\n`;
  return { subject: c.subject(d.year, headline(d, lang)), html, text };
}
