import { Fragment } from "react";
import { Play } from "lucide-react";
import type { Medium } from "@/domain/mediumCopy";
import { personaOf, seatRows, yearCells, type Recap, type RecapTitle, type RecapVersus } from "@/domain/yearRecap";
import { gridArt } from "@/lib/artwork";
import { t, tv } from "@/lib/i18n";
import { hueOf } from "@/ui/posterBg";
import { hoursOf, lower, monthName, num, personaName, titleName } from "@/features/recap/recapText";

/** Una frase traducida con sus **negritas**: la traducción las puede mover. */
export function Rich({ children }: { children: string }) {
  return <>{children.split("**").map((s, i) => (i % 2 ? <b key={i}>{s}</b> : <Fragment key={i}>{s}</Fragment>))}</>;
}

export function Brand({ size = 28 }: { size?: number }) {
  return (
    <span className="yr-brand" style={{ fontSize: size * 0.6 }}>
      <i style={{ width: size, height: size, borderRadius: size * 0.24 }}><Play size={size * 0.5} fill="currentColor" strokeWidth={0} /></i>
      Reel
    </span>
  );
}

/** La firma del resumen: un fotograma por día y una fila por mes. */
export function YearStrip({ year, days, highlight = [], animate = false, tall = false }: {
  year: number; days?: Record<string, Medium>; highlight?: number[]; animate?: boolean; tall?: boolean;
}) {
  const w = 8, gx = 2.4, h = tall ? 19 : 15, gy = tall ? 8 : 6, x0 = 20;
  const width = x0 + 31 * (w + gx) - gx;
  const height = 12 * (h + gy) - gy;
  return (
    <svg className="yr-strip" role="img" viewBox={`0 0 ${width} ${height}`}
      aria-label={tv("The days of {year} with something watched or finished", { year })}>
      {yearCells(year, days).map((row, m) => {
        const on = highlight.length === 0 || highlight.includes(m);
        return (
          <g key={m} className={animate ? "yr-strip-row" : undefined} style={animate ? { animationDelay: `${m * 70}ms` } : undefined}>
            <text x={0} y={m * (h + gy) + h - 3.5} className={highlight.includes(m) ? "on" : undefined}>{monthName(m, "narrow")}</text>
            {row.map((c) => (
              <rect key={c.day} x={x0 + (c.day - 1) * (w + gx)} y={m * (h + gy)} width={w} height={h} rx={1.8}
                data-medium={c.medium ?? undefined} opacity={c.medium && !on ? 0.58 : 1} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function Legend() {
  const items: [Medium, string][] = [["tv", t("recap: Series")], ["movie", t("recap: Films")], ["game", t("recap: Finished game")]];
  return (
    <div className="yr-legend">
      {items.map(([k, label]) => <span key={k}><i data-medium={k} />{label}</span>)}
    </div>
  );
}

/** La carátula, sobre un bloque con su nombre que es lo que queda si no llega. */
export function Cover({ of, width }: { of: RecapTitle; width: number | string }) {
  const name = titleName(of);
  const src = gridArt(of.kind, of.poster);
  return (
    <span className="yr-cover" style={{ width, background: `hsl(${hueOf(of.name)} 46% 24%)` }}>
      <span>{name}</span>
      {src && <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}

export function Seats({ total, lit, label }: { total: number; lit: number; label: string }) {
  const { rows } = seatRows(total, lit);
  const widest = Math.max(...rows.map((r) => r.length));
  const step = Math.min(27, 338 / widest);
  const line = step * 1.38;
  const bend = (off: number) => (off * off * 34) / (widest * widest);
  const height = rows.length * line + bend(widest / 2) + 4;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 342 ${height.toFixed(1)}`} className="yr-seats">
      {rows.flatMap((row, r) => row.map((on, c) => {
        const off = c - (row.length - 1) / 2;
        return <circle key={`${r}-${c}`} cx={171 + off * step} cy={bend(widest / 2) + step * 0.5 + r * line - bend(off)} r={step * 0.38} opacity={on ? 1 : 0.22} />;
      }))}
    </svg>
  );
}

/** Tu nota y la media sobre la misma regla del 0 al 10. */
export function VersusRow({ of, note, me }: { of: RecapVersus; note: string; me: string }) {
  const average = of.kind === "game" ? t("IGDB average") : t("TMDB average");
  const lo = Math.min(of.score, of.average), hi = Math.max(of.score, of.average);
  /* Con las dos notas casi juntas las cifras se pisarían: se separan alrededor
     del centro, y los puntos de la regla siguen donde toca. */
  const gap = Math.max(0, 2.9 - (hi - lo)) / 2;
  const at = (v: number) => Math.min(9.1, Math.max(0.9, v === lo ? Math.min(v - gap, 9.1 - 2.9) : v + gap)) * 10;
  return (
    <div className="yr-versus" data-tint={of.kind}>
      <div className="yr-row">
        <Cover of={of} width={56} />
        <div><strong>{titleName(of)}</strong><small>{note}</small></div>
      </div>
      <div className="yr-versus-n">
        <span className="me" style={{ left: `${at(of.score)}%` }}><b>{num(of.score)}</b><small>{me}</small></span>
        <span style={{ left: `${at(of.average)}%` }}><b>{num(of.average, 1)}</b><small>{average}</small></span>
      </div>
      <div className="yr-rule">
        <i style={{ left: `${lo * 10}%`, width: `${(hi - lo) * 10}%` }} />
        <em style={{ left: `${of.average * 10}%` }} />
        <em className="me" style={{ left: `${of.score * 10}%` }} />
      </div>
    </div>
  );
}

/** La tarjeta que se guarda y se enseña: el año entero en un vistazo. */
export function Summary({ recap, handle }: { recap: Recap; handle: string }) {
  const p = personaOf(recap);
  const n = recap.totals;
  const figures: [string, string][] = n ? ([
    [`${num(hoursOf(n.tvMinutes + n.movieMinutes))} h`, t("recap: watching")],
    [num(n.episodes), t(n.episodes === 1 ? "recap: episode" : "recap: episodes")],
    [num(n.movies), t(n.movies === 1 ? "recap: film" : "recap: films")],
    [num(n.games), t(n.games === 1 ? "recap: game" : "recap: games")],
  ] as [string, string][]).filter(([v]) => v !== "0" && v !== "0 h") : [];
  const best: [Medium, string, RecapTitle | undefined][] = [
    ["tv", t("recap: Show"), recap.shows?.[0]], ["movie", t("recap: Film"), recap.movies?.[0]], ["game", t("recap: Game"), recap.games?.[0]],
  ];
  return (
    <div className="yr-summary">
      <div className="yr-between"><Brand size={24} /><small>@{handle}</small></div>
      <h2>{p ? tv("My {year}: {persona}", { year: recap.year, persona: lower(personaName(p.key)) }) : tv("My {year}", { year: recap.year })}</h2>
      <YearStrip year={recap.year} days={recap.days} />
      <div className="yr-between">
        {figures.map(([v, label]) => <div key={label} className="yr-fig"><b>{v}</b><small>{label}</small></div>)}
      </div>
      <ul>
        {best.map(([k, label, x]) => x && <li key={k}><i data-medium={k} /><span>{label} <b>{titleName(x)}</b></span></li>)}
      </ul>
    </div>
  );
}
