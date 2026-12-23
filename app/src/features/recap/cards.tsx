import type { Medium } from "@/domain/mediumCopy";
import {
  busiestWindow, cardsOf, daysInYear, activeDays, peak, personaOf, seatRows, valley, wholeDays,
  type CardKey, type Recap, type RecapPlay,
} from "@/domain/yearRecap";
import { t, tv } from "@/lib/i18n";
import {
  capital, clock, dayMonth, duration, genreName, hoursOf, listOf, mediumNoun, monthName, num, personaBlurb,
  personaName, plural, titleName, weekdayName, type Who,
} from "@/features/recap/recapText";
import { Cover, Legend, Rich, Seats, Summary, VersusRow, YearStrip } from "@/features/recap/pieces";

/* Una función por tarjeta. Solo se pintan las que `cardsOf` ha dejado pasar, así
   que aquí se da por hecho que hay algo que contar. */

function CoverCard({ recap, who }: { recap: Recap; who: Who }) {
  return (
    <>
      <div className="yr-year">{recap.year}</div>
      <YearStrip year={recap.year} />
      <h1 className="sm">{tv("{name}, your year had {n} frames", { name: who.name, n: daysInYear(recap.year) })}</h1>
      <p className="dim">{t("Let's light them up.")}</p>
    </>
  );
}

function ShortCard({ recap }: { recap: Recap }) {
  const n = recap.ratings ?? 0;
  return (
    <>
      <h1>{tv("In {year} you moved into Reel", { year: recap.year })}</h1>
      <p className="dim">{t("There isn't a year to sum up yet, but we already know what you like.")}</p>
      {n > 0 && <div className="yr-big" data-tint="tv" data-len={num(n).length}><b>{num(n)}</b><strong>{t(n === 1 ? "rating given" : "ratings given")}</strong></div>}
      <p className="yr-foot">{tv("Mark what you watch in {next} and next January you'll have the whole recap.", { next: recap.year + 1 })}</p>
    </>
  );
}

function ImportedCard({ recap }: { recap: Recap }) {
  const im = recap.imported!;
  const rows: [Medium, number][] = [["tv", im.shows], ["movie", im.movies], ["game", im.games]];
  return (
    <>
      <h1>{t("This is your profile")}</h1>
      <p className="dim">
        {im.since && im.since < recap.year
          ? tv("You imported your history when you joined Reel. It goes back to {year}.", { year: im.since })
          : t("You imported your history when you joined Reel.")}
      </p>
      <div className="yr-imported">
        {rows.filter(([, n]) => n > 0).map(([k, n]) => (
          <div key={k} data-tint={k}>
            <b>{num(n)}</b>
            <span><strong>{mediumNoun(k, n)}</strong><small>{capital(listOf(im.genres[k].map(genreName)))}</small></span>
          </div>
        ))}
      </div>
      {im.covers.length >= 4 && (
        <div className="yr-covers four">{im.covers.slice(0, im.covers.length >= 8 ? 8 : 4).map((c) => <Cover key={`${c.kind}-${c.name}`} of={c} width="100%" />)}</div>
      )}
      {cardsOf(recap)[0] !== "short" && <p className="yr-foot">{tv("From here on, only what you watched and played in {year} counts.", { year: recap.year })}</p>}
    </>
  );
}

function HoursCard({ recap }: { recap: Recap }) {
  const n = recap.totals!;
  const total = n.tvMinutes + n.movieMinutes;
  const hours = hoursOf(total);
  const whole = wholeDays(total);
  /* Hasta cuatro días, una fila por día y un bloque por hora; con más, un bloque
     por día entero, que mil horas a bloque por hora no caben en un teléfono. */
  const perHour = hours <= 96;
  const blocks = perHour ? hours : Math.max(1, Math.round(hours / 24));
  const tvBlocks = Math.round((n.tvMinutes / total) * blocks);
  const color = (i: number): Medium | undefined => (i < tvBlocks ? "tv" : i < blocks ? "movie" : undefined);
  const daysText = whole && (
    whole.how === "almost" ? plural(whole.n, "Almost one whole day", "Almost {n} whole days")
      : whole.how === "over" ? plural(whole.n, "More than one whole day", "More than {n} whole days")
        : plural(whole.n, "One whole day", "{n} whole days"));
  const what = n.tvMinutes === 0 ? t("of films") : n.movieMinutes === 0 ? t("of series") : t("of series and films");
  return (
    <>
      <div className="yr-hours" data-len={num(hours).length}><b>{num(hours)}</b><strong>{t(hours === 1 ? "hour" : "hours")}</strong></div>
      <h1 className="sm">{what}{daysText && `. ${daysText}`}</h1>
      {perHour ? (
        <div className="yr-dayrows">
          {Array.from({ length: Math.ceil(hours / 24) }, (_, d) => (
            <div key={d}><small>{tv("Day {n}", { n: d + 1 })}</small>
              <span>{Array.from({ length: 24 }, (_, h) => <i key={h} data-medium={color(d * 24 + h)} />)}</span></div>
          ))}
        </div>
      ) : (
        <>
          <div className="yr-dayblocks">{Array.from({ length: blocks }, (_, i) => <i key={i} data-medium={color(i)} />)}</div>
          <p className="dim">{t("Each block is a whole day.")}</p>
        </>
      )}
      <div className="yr-legend strong">
        {n.tvMinutes > 0 && <span><i data-medium="tv" />{t("recap: Series")}, {duration(n.tvMinutes)}</span>}
        {n.movieMinutes > 0 && <span><i data-medium="movie" />{t("recap: Films")}, {duration(n.movieMinutes)}</span>}
      </div>
    </>
  );
}

function FramesCard({ recap }: { recap: Recap }) {
  const months = recap.months ?? [];
  const hasTv = months.some((n) => n > 0);
  const hi = peak(months), lo = valley(months);
  return (
    <>
      <h1>{tv("{n} days with something to tell", { n: num(activeDays(recap)) })}</h1>
      <YearStrip year={recap.year} days={recap.days} highlight={hasTv ? [hi, lo] : []} animate tall />
      <Legend />
      {hasTv && (
        <p>
          <Rich>{plural(months[hi], "**{month}** was your month, with one episode.", "**{month}** was your month, with {n} episodes.", { month: capital(monthName(hi)) })}</Rich>{" "}
          <Rich>{months[lo] === 0
            ? tv("In **{month}**, none.", { month: monthName(lo) })
            : plural(months[lo], "In **{month}** you watched one.", "In **{month}** you watched {n}.", { month: monthName(lo) })}</Rich>
        </p>
      )}
    </>
  );
}

function ShowsCard({ recap }: { recap: Recap }) {
  const [top, ...rest] = recap.shows!;
  const n = recap.totals!;
  const mins = top.minutes ?? 0;
  return (
    <>
      <p>{t("The show you gave the most hours to")}</p>
      <div className="yr-hero">
        <Cover of={top} width={138} />
        <div>
          <b>{mins >= 60 ? `${num(hoursOf(mins))} h` : `${mins} min`}</b>
          <strong>{titleName(top)}</strong>
          <span>{plural(top.episodes ?? 0, "one episode", "{n} episodes")}</span>
          {(top.seasons ?? 1) > 1 && <span>{tv("{n} seasons", { n: top.seasons! })}</span>}
        </div>
      </div>
      <ol className="yr-list" start={2}>
        {rest.map((s, i) => (
          <li key={s.name} className="yr-row">
            <b className="yr-pos">{i + 2}</b><Cover of={s} width={44} />
            <div><strong>{titleName(s)}</strong><small>{plural(s.episodes ?? 0, "one episode", "{n} episodes")}</small></div>
            <em>{duration(s.minutes ?? 0)}</em>
          </li>
        ))}
      </ol>
      {n.shows > 1 && <p>{tv("You watched {episodes} episodes of {shows} series.", { episodes: num(n.episodes), shows: num(n.shows) })}</p>}
    </>
  );
}

function MoviesCard({ recap }: { recap: Recap }) {
  const n = recap.totals!.movies;
  const best = recap.movies![0].score;
  const title = best == null
    ? plural(n, "One film this year", "{N} films this year")
    : plural(n, "One film, and you gave it {score} out of 10", "{N} films, and you gave the best {score} out of 10", { score: best });
  return (
    <>
      <h1>{title}</h1>
      <ul className="yr-list wide">
        {recap.movies!.map((m) => (
          <li key={m.name} className="yr-row">
            <Cover of={m} width={92} />
            <div><strong>{titleName(m)}</strong><small>{m.date && dayMonth(m.date)}{(m.minutes ?? 0) > 0 && <><br />{duration(m.minutes!)}</>}</small></div>
            {m.score != null && <b className="yr-score">{m.score}</b>}
          </li>
        ))}
      </ul>
    </>
  );
}

function GameTile({ game }: { game: RecapPlay }) {
  return (
    <div>
      <Cover of={game} width="100%" />
      <strong>{titleName(game)}</strong>
      <small>{game.date && dayMonth(game.date)}<br />{game.score != null ? <b>{tv("You gave it {score}", { score: game.score })}</b> : t("No rating yet")}</small>
    </div>
  );
}

function GamesCard({ recap }: { recap: Recap }) {
  const games = recap.games ?? [];
  const n = recap.totals?.games ?? 0;
  const most = recap.mostPlayed;
  return (
    <>
      <h1>{n > 0 ? plural(n, "You finished one game", "You finished {n} games") : t("The game that keeps you coming back")}</h1>
      {games.length > 0 && <div className="yr-games" data-n={games.length}>{games.map((g) => <GameTile key={g.name} game={g} />)}</div>}
      {most && (
        <div className="yr-foot yr-most">
          {games.length === 0 && <Cover of={most} width={138} />}
          <b>{num(hoursOf(most.minutes))} h</b>
          <p><Rich>{tv("in **{game}** since you've had it, not just this year.", { game: titleName(most) })}</Rich></p>
        </div>
      )}
    </>
  );
}

function RhythmCard({ recap }: { recap: Recap }) {
  const days = recap.weekdays!;
  const top = peak(days);
  const max = days[top];
  const total = days.reduce((a, b) => a + b, 0);
  const win = busiestWindow(recap.hours ?? []);
  const day = weekdayName(top);
  return (
    <>
      <h1>{capital(tv("{day} is your day", { day }))}</h1>
      <p className="dim">{tv(
        // Lo marcado de golpe no está aquí: sin decirlo, este total no cuadra con el de las horas.
        total < (recap.totals?.episodes ?? 0)
          ? "{n} of the {total} episodes you marked as you went landed on a {day}."
          : "{n} of your {total} episodes landed on a {day}.",
        { n: num(max), total: num(total), day })}</p>
      <div className="yr-bars">
        {days.map((n, d) => (
          <div key={d} data-on={d === top || undefined}><div><b>{num(n)}</b><i style={{ flexBasis: `${(n / max) * 100}%` }} /></div><span>{weekdayName(d, "narrow")}</span></div>
        ))}
      </div>
      {win && win.total >= 10 && (
        <div className="yr-foot yr-row"><b className="yr-pct">{Math.round(win.share * 100)} %</b>
          <p>{tv("of what you marked in the app was between {from} and {to}.", { from: clock(win.from), to: clock(win.from + 4) })}</p></div>
      )}
    </>
  );
}

function VersusCard({ recap }: { recap: Recap }) {
  const { above, below } = recap.versus!;
  return (
    <>
      <h1>{t("You against the world")}</h1>
      <p className="dim">{t("Where your score strayed furthest from the average.")}</p>
      {above && <VersusRow of={above} me={t("recap: You")} note={above.score === 10 ? t("A 10, no arguments") : t("You liked it more than most")} />}
      {below && <VersusRow of={below} me={t("recap: You")} note={t("It didn't win you over")} />}
    </>
  );
}

function FriendsCard({ recap }: { recap: Recap }) {
  const { onlyYou, together } = recap.friends!;
  const most = together[0]?.friends ?? 0;
  const same = together.filter((x) => x.friends === most);
  const names = listOf(same.map((x) => `**${titleName(x)}**`));
  return (
    <>
      <h1 className="md">{onlyYou.length > 0
        ? plural(onlyYou.length, "One show none of your friends have watched", "{N} shows none of your friends have watched")
        : t("You're in good company")}</h1>
      {onlyYou.length > 0 && <div className="yr-covers four">{onlyYou.slice(0, 8).map((x) => <Cover key={x.name} of={x} width="100%" />)}</div>}
      {same.length > 0 && (
        <p className="yr-foot"><Rich>{same.length === 1
          ? tv("At the other end, {n} of your friends have watched {names}.", { n: most, names })
          : tv("At the other end, {names}: {n} of your friends have watched each.", { n: most, names })}</Rich></p>
      )}
    </>
  );
}

/** Lo que explica el personaje, en segunda persona o contado a otros. */
export function PersonaWhy({ recap, you }: { recap: Recap; you: boolean }) {
  const p = personaOf(recap)!;
  const g = p.genre;
  const total = recap.totals?.episodes;
  if (!g) return <p>{personaBlurb(p.key)}</p>;
  const genre = genreName(g.name);
  const names = listOf(g.shows.map((s) => `**${titleName(s)}**`));
  const line = g.episodes != null && total != null
    ? tv(you ? "{n} of your {total} episodes were {genre}, with {names} in the lead." : "{n} of {total} episodes were {genre}, with {names} in the lead.",
      { n: num(g.episodes), total: num(total), genre, names })
    : tv("Above all {genre}, with {names} in the lead.", { genre, names });
  return <><p><Rich>{line}</Rich></p><p>{personaBlurb(p.key)}</p></>;
}

function PersonaCard({ recap }: { recap: Recap }) {
  const p = personaOf(recap)!;
  const total = recap.totals?.episodes ?? 0;
  const lit = p.genre?.episodes ?? 0;
  const percent = p.genre != null && seatRows(total, lit).percent;
  return (
    <>
      <p>{tv("Your {year} character", { year: recap.year })}</p>
      <h1 className="xl">{personaName(p.key)}</h1>
      {p.genre && (
        <>
          <Seats total={total} lit={lit} label={tv("{n} of {total} seats lit", { n: num(lit), total: num(total) })} />
          <small>{percent
            ? t("Each seat is one percent of your episodes. The dark ones gave you this character.")
            : t("Each seat is an episode. The dark ones gave you this character.")}</small>
        </>
      )}
      <PersonaWhy recap={recap} you />
    </>
  );
}

export function RecapCard({ card, recap, who }: { card: CardKey; recap: Recap; who: Who }) {
  switch (card) {
    case "cover": return <CoverCard recap={recap} who={who} />;
    case "short": return <ShortCard recap={recap} />;
    case "imported": return <ImportedCard recap={recap} />;
    case "hours": return <HoursCard recap={recap} />;
    case "frames": return <FramesCard recap={recap} />;
    case "shows": return <ShowsCard recap={recap} />;
    case "movies": return <MoviesCard recap={recap} />;
    case "games": return <GamesCard recap={recap} />;
    case "rhythm": return <RhythmCard recap={recap} />;
    case "versus": return <VersusCard recap={recap} />;
    case "friends": return <FriendsCard recap={recap} />;
    case "persona": return <PersonaCard recap={recap} />;
    case "final": return <Summary recap={recap} handle={who.handle} />;
  }
}
