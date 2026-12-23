import { useEffect, type ReactNode } from "react";
import { useParams } from "react-router";
import type { Medium } from "@/domain/mediumCopy";
import {
  activeDays, busiestWindow, importedCount, MIN_IMPORTED, peak, personaOf, type RecapTitle,
} from "@/domain/yearRecap";
import { t, tv } from "@/lib/i18n";
import { setLangOverride } from "@/lib/locale";
import { useSharedRecap, type SharedRecap } from "@/lib/yearRecap";
import {
  capital, clock, dayMonth, genreName, hoursOf, listOf, mediumNoun, num, personaName, plural, titleName, weekdayName,
} from "@/features/recap/recapText";
import { PersonaWhy } from "@/features/recap/cards";
import { Brand, Cover, Legend, VersusRow, YearStrip } from "@/features/recap/pieces";
import "@/styles/recap.css";

/* Lo que ve alguien sin cuenta. Cada bloque existe solo si su dueño lo eligió:
   lo que no se comparte no llega hasta aquí (rpc_shared_recap). */

function Block({ medium, title, headline, items }: {
  medium: Medium; title: string; headline?: string; items: { of: RecapTitle; sub?: string }[];
}) {
  return (
    <section className="yp-block" data-tint={medium}>
      <h2>{title}</h2>
      {headline && <strong>{headline}</strong>}
      <ul>{items.map(({ of, sub }) => (
        <li key={of.name} className="yr-row"><Cover of={of} width={48} /><div><strong>{titleName(of)}</strong>{sub && <small>{sub}</small>}</div></li>
      ))}</ul>
    </section>
  );
}

function Shared({ r }: { r: SharedRecap }) {
  const n = r.totals;
  const persona = personaOf(r);
  const win = r.hours ? busiestWindow(r.hours) : null;
  const versus = [r.versus?.above, r.versus?.below].filter((x) => x != null);
  const score = (x: { kind: Medium; score?: number | null; date?: string }) =>
    x.score != null ? tv("Rated it {score}", { score: x.score })
      : x.date ? tv(x.kind === "game" ? "Finished on {date}" : "Watched on {date}", { date: dayMonth(x.date) }) : undefined;
  const top = r.shows?.[0];
  const im = r.imported;
  const figures: [string, string][] = n ? ([
    [`${num(hoursOf(n.tvMinutes + n.movieMinutes))} h`, t("of series and films")],
    [num(n.episodes), plural(n.shows, "episodes of one show", "episodes of {n} shows")],
    [num(n.movies), t(n.movies === 1 ? "recap: film" : "recap: films")],
    [num(n.games), t(n.games === 1 ? "finished game" : "finished games")],
  ] as [string, string][]).filter(([v]) => v !== "0" && v !== "0 h") : [];
  return (
    <div className="yp">
      <header className="yr-between"><Brand size={32} /><a href="#que-es">{t("What Reel is")}</a></header>
      <div className="yp-hero">
        <div>
          <h1>{tv("{name}'s {year}", { name: r.name, year: r.year })}</h1>
          {r.days && <p className="dim">{plural(activeDays(r), "One day with something watched or finished.", "{n} days with something watched or finished. Each lit frame is one.")}</p>}
        </div>
        {r.days && <div><YearStrip year={r.year} days={r.days} tall /><Legend /></div>}
      </div>
      {figures.length > 0 && <div className="yp-figures">{figures.map(([v, label]) => <div key={label} className="yr-fig"><b>{v}</b><small>{label}</small></div>)}</div>}
      <div className="yp-blocks">
        {top && <Block medium="tv" title={t("recap: Series")}
          headline={top.minutes != null && top.minutes >= 60 ? tv("{hours} hours with {show}", { hours: num(hoursOf(top.minutes)), show: titleName(top) }) : titleName(top)}
          items={r.shows!.slice(0, 3).map((s) => ({ of: s, sub: s.episodes != null ? plural(s.episodes, "one episode", "{n} episodes") : undefined }))} />}
        {r.movies?.[0] && <Block medium="movie" title={t("recap: Films")} headline={r.movies[0].score != null ? tv("The best one got {score}", { score: r.movies[0].score }) : undefined}
          items={r.movies.map((m) => ({ of: m, sub: score(m) }))} />}
        {r.games?.[0] && <Block medium="game" title={t("recap: Games")} headline={n ? plural(n.games, "One game finished", "{N} games finished") : undefined}
          items={r.games.slice(0, 3).map((g) => ({ of: g, sub: score(g) }))} />}
      </div>
      {persona && (
        <section className="yp-split">
          <div><p className="dim">{t("Character of the year")}</p><h2>{personaName(persona.key)}</h2></div>
          <div><PersonaWhy recap={r} you={false} /></div>
        </section>
      )}
      {versus.length > 0 && (
        <section className="yp-versus">
          <h3>{tv("{name} against the world", { name: r.name })}</h3>
          <div>{versus.map((v) => <VersusRow key={v.name} of={v} me={r.name} note={v.score > v.average ? t("Above the average") : t("Below the average")} />)}</div>
        </section>
      )}
      {r.weekdays && Math.max(...r.weekdays) > 0 && (
        <section className="yp-profile">
          <h3>{capital(tv("{day} is the day", { day: weekdayName(peak(r.weekdays)) }))}</h3>
          {win && win.total >= 10 && <p>{tv("And {n}% of what was marked in the app was between {from} and {to}.", { n: Math.round(win.share * 100), from: clock(win.from), to: clock(win.from + 4) })}</p>}
        </section>
      )}
      {im && importedCount(r) >= MIN_IMPORTED && (
        <section className="yp-profile">
          <h3>{tv("{name}'s profile", { name: r.name })}</h3>
          <p className="dim">{t("The history imported on joining Reel, from before and beyond this year.")}</p>
          <div className="yr-imported">
            {([["tv", im.shows], ["movie", im.movies], ["game", im.games]] as [Medium, number][]).filter(([, c]) => c > 0).map(([k, c]) => (
              <div key={k} data-tint={k}><b>{num(c)}</b><span><strong>{mediumNoun(k, c)}</strong><small>{capital(listOf(im.genres[k].map(genreName)))}</small></span></div>
            ))}
          </div>
        </section>
      )}
      <section id="que-es" className="yp-about">
        <div><h3>{t("Reel keeps what you watch and what you play")}</h3>
          <p className="dim">{tv("It's a small app made for a group of friends, and you join by invitation. If you'd like one, ask {name}.", { name: r.name })}</p></div>
        <a className="yr-cta" href="/">{t("I have an invitation")}</a>
      </section>
    </div>
  );
}

export default function SharedRecapPage() {
  const token = useParams().token ?? "";
  const q = useSharedRecap(token);
  useEffect(() => () => setLangOverride(null), []);
  useEffect(() => { if (q.data) document.title = `${tv("{name}'s {year}", { name: q.data.name, year: q.data.year })} · Reel`; }, [q.data]);
  let content: ReactNode = null;
  if (q.data) content = <Shared r={q.data} />;
  else if (q.isFetched) content = (
    <div className="yp yp-gone">
      <Brand size={32} />
      <h1>{q.isError ? t("We couldn't load this recap") : t("This link is no longer active")}</h1>
      <p className="dim">{q.isError ? t("Check your connection and try again.") : t("Whoever shared it may have turned it off.")}</p>
      <a className="yr-cta" href="/">{t("Go to Reel")}</a>
    </div>
  );
  return <main className="yr-stage page" data-theme="dark">{content}</main>;
}
