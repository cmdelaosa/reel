import type { Medium } from "@/domain/mediumCopy";
import { personaOf, yearCells, type Recap, type ShareOptions } from "@/domain/yearRecap";
import { t, tv } from "@/lib/i18n";
import { hoursOf, lower, monthName, num, personaName, titleName, type Who } from "@/features/recap/recapText";

/* Las dos imágenes del resumen, pintadas en el navegador del dueño: la vista
   previa del enlace (1200×630) y la de historias (1080×1920). Aquí y no en el
   servidor porque así no hace falta ningún servicio nuevo, y porque las dos
   respetan lo mismo que la página: lo que está apagado no se dibuja. */

const BG = "#0b0d12", TEXT = "#eef1f7", DIM = "#9aa4b8", OFF = "rgba(255,255,255,.1)";
const COLOR: Record<Medium, string> = { tv: "#ff6a5c", movie: "#35c5d9", game: "#8b7cff" };
const FONT = '"Inter Variable", Inter, system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;

function text(c: Ctx, s: string, x: number, y: number, size: number, weight: number, color = TEXT, track = 0) {
  c.font = `${weight} ${size}px ${FONT}`;
  c.fillStyle = color;
  if ("letterSpacing" in c) c.letterSpacing = `${size * track}px`;
  c.fillText(s, x, y);
}

/** Parte en líneas que caben y devuelve cuánto ha ocupado. Encoge antes que
 *  pasarse de `maxLines`: un nombre largo no puede empujar lo de abajo. */
function block(c: Ctx, s: string, x: number, y: number, width: number, size: number, maxLines: number): number {
  let lines: string[] = [];
  for (; size > 20; size -= 4) {
    c.font = `900 ${size}px ${FONT}`;
    if ("letterSpacing" in c) c.letterSpacing = `${size * -0.05}px`;
    lines = [];
    for (const w of s.split(" ")) {
      const last = lines[lines.length - 1];
      // Tras los dos puntos, línea nueva: «Mi 2026:» es el titular y lo otro, la respuesta.
      if (last != null && !last.endsWith(":") && c.measureText(`${last} ${w}`).width <= width) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    if (lines.length <= maxLines && lines.every((l) => c.measureText(l).width <= width)) break;
  }
  lines.forEach((l, i) => text(c, l, x, y + size * (0.8 + i * 0.96), size, 900, TEXT, -0.05));
  return size * 0.96 * lines.length;
}

function clip(c: Ctx, s: string, width: number): string {
  if (c.measureText(s).width <= width) return s;
  let out = s;
  while (out.length > 1 && c.measureText(`${out}…`).width > width) out = out.slice(0, -1);
  return `${out.trimEnd()}…`;
}

function brand(c: Ctx, x: number, y: number, size: number) {
  c.fillStyle = COLOR.tv;
  c.beginPath(); c.roundRect(x, y, size, size, size * 0.24); c.fill();
  c.fillStyle = "#241009";
  c.beginPath();
  c.moveTo(x + size * 0.38, y + size * 0.29); c.lineTo(x + size * 0.72, y + size * 0.5); c.lineTo(x + size * 0.38, y + size * 0.71);
  c.closePath(); c.fill();
  text(c, "Reel", x + size * 1.22, y + size * 0.7, size * 0.6, 700);
}

function strip(c: Ctx, recap: Recap, x: number, y: number, width: number, height: number, labels: boolean) {
  const x0 = labels ? width * 0.062 : 0;
  const step = (width - x0) / 31, line = height / 12;
  yearCells(recap.year, recap.days).forEach((row, m) => {
    if (labels) text(c, monthName(m, "narrow"), x, y + m * line + line * 0.52, line * 0.5, 600, DIM);
    for (const d of row) {
      c.fillStyle = d.medium ? COLOR[d.medium] : OFF;
      c.beginPath(); c.roundRect(x + x0 + (d.day - 1) * step, y + m * line, step * 0.77, line * 0.7, step * 0.17); c.fill();
    }
  });
}

/** Lo que la imagen puede contar con estas opciones; la misma lista que aplica
 *  `rpc_shared_recap`. */
export function visible(recap: Recap, o: ShareOptions): Recap {
  return {
    year: recap.year,
    totals: o.amounts ? recap.totals : undefined,
    days: o.days ? recap.days : undefined,
    shows: o.titles ? recap.shows : undefined,
    movies: o.titles ? recap.movies : undefined,
    games: o.titles ? recap.games : undefined,
    genres: o.titles ? recap.genres : undefined,
  };
}

function figures(r: Recap): [Medium, number, string][] {
  const n = r.totals;
  if (!n) return [];
  return ([
    ["tv", n.episodes, t(n.episodes === 1 ? "recap: episode" : "recap: episodes")],
    ["movie", n.movies, t(n.movies === 1 ? "recap: film" : "recap: films")],
    ["game", n.games, t(n.games === 1 ? "recap: game" : "recap: games")],
  ] as [Medium, number, string][]).filter(([, v]) => v > 0);
}

async function canvas(width: number, height: number, draw: (c: Ctx) => void): Promise<Blob> {
  // Sin esto el primer trazo sale con la letra de respaldo.
  await Promise.all([600, 700, 900].map((w) => document.fonts.load(`${w} 40px ${FONT}`)));
  const el = document.createElement("canvas");
  el.width = width; el.height = height;
  const c = el.getContext("2d");
  if (!c) throw new Error("canvas 2d unavailable");
  c.fillStyle = BG; c.fillRect(0, 0, width, height);
  draw(c);
  return new Promise((ok, ko) => el.toBlob((b) => (b ? ok(b) : ko(new Error("canvas toBlob"))), "image/png"));
}

/** La vista previa al pegar el enlace. */
export const linkImage = (full: Recap, options: ShareOptions, who: Who): Promise<Blob> =>
  canvas(1200, 630, (c) => {
    const r = visible(full, options);
    const p = personaOf(r);
    const wide = r.days == null;
    brand(c, 64, 56, 56);
    const title = p ? `${who.name}, ${lower(personaName(p.key))}` : tv("{name}'s {year}", { name: who.name, year: r.year });
    const used = block(c, title, 64, 190, wide ? 1070 : 540, wide ? 128 : 88, wide ? 2 : 3);
    text(c, tv("{year} in series, films and games", { year: r.year }), 64, 190 + used + 40, 27, 400, DIM);
    let x = 64;
    for (const [k, n, label] of figures(r)) {
      const s = `${num(n)} ${label}`;
      text(c, s, x, 566, 27, 700, k === "game" ? "#a99eff" : COLOR[k]);
      x += c.measureText(s).width + 22;
    }
    if (!wide) strip(c, r, 660, 64, 476, 520, false);
  });

/** La de historias, para guardar. Lleva la dirección, así que solo cuenta lo
 *  mismo que el enlace. */
export const storyImage = (full: Recap, options: ShareOptions, who: Who, url: string): Promise<Blob> =>
  canvas(1080, 1920, (c) => {
    const r = visible(full, options);
    const p = personaOf(r);
    const x = 96, w = 888;
    brand(c, x, 250, 64);
    const handle = `@${who.handle}`;
    c.font = `400 32px ${FONT}`;
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    text(c, handle, x + w - c.measureText(handle).width, 294, 32, 400, DIM);
    let y = 370;
    y += block(c, p ? tv("My {year}: {persona}", { year: r.year, persona: lower(personaName(p.key)) }) : tv("My {year}", { year: r.year }), x, y, w, 96, 2) + 48;
    if (r.days) { strip(c, r, x, y, w, 560, true); y += 560 + 20; }
    const n = r.totals;
    if (n) {
      const cells: [string, string][] = ([
        [`${num(hoursOf(n.tvMinutes + n.movieMinutes))} h`, t("recap: watching")],
        ...figures(r).map(([, v, label]) => [num(v), label] as [string, string]),
      ] as [string, string][]).filter(([v]) => v !== "0 h");
      // De borde a borde: el mismo hueco entre bloques, sea cual sea su ancho.
      const widths = cells.map(([v, label]) => {
        c.font = `900 88px ${FONT}`;
        if ("letterSpacing" in c) c.letterSpacing = "-4.4px";
        const figure = c.measureText(v).width;
        c.font = `400 30px ${FONT}`;
        if ("letterSpacing" in c) c.letterSpacing = "0px";
        return Math.max(figure, c.measureText(label).width);
      });
      const gap = cells.length > 1 ? (w - widths.reduce((a, b) => a + b, 0)) / (cells.length - 1) : 0;
      let cx = x;
      cells.forEach(([v, label], i) => {
        text(c, v, cx, y + 90, 88, 900, TEXT, -0.05);
        text(c, label, cx, y + 134, 30, 400, DIM);
        cx += widths[i] + gap;
      });
      y += 200;
    }
    for (const [k, label, best] of [["tv", t("recap: Show"), r.shows?.[0]], ["movie", t("recap: Film"), r.movies?.[0]], ["game", t("recap: Game"), r.games?.[0]]] as const) {
      if (!best) continue;
      c.fillStyle = COLOR[k];
      c.beginPath(); c.roundRect(x, y + 8, 18, 28, 4); c.fill();
      text(c, label, x + 42, y + 34, 34, 400, DIM);
      const lx = x + 42 + c.measureText(`${label} `).width;
      c.font = `700 34px ${FONT}`;
      text(c, clip(c, titleName(best), x + w - lx), lx, y + 34, 34, 700);
      y += 62;
    }
    c.font = `400 32px ${FONT}`;
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    // Letra a letra: Inter cambia la «x» entre cifras por «×», y la dirección que
    // alguien copie de la imagen tiene que funcionar. En canvas `calt` no se apaga.
    const widths = [...url].map((ch) => c.measureText(ch).width);
    let ux = (1080 - widths.reduce((a, b) => a + b, 0)) / 2;
    [...url].forEach((ch, i) => { text(c, ch, ux, 1640, 32, 400, DIM); ux += widths[i]; });
  });
