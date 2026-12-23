import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "@/features/auth/AuthProvider";
import { cardsOf } from "@/domain/yearRecap";
import { t, tv } from "@/lib/i18n";
import { useSetPref } from "@/lib/notificationPrefs";
import { useYearRecap, type OwnRecap } from "@/lib/yearRecap";
import { RecapCard } from "@/features/recap/cards";
import { CARD_TINT, PRIVATE_CARDS, type Who } from "@/features/recap/recapText";
import { ShareRecap } from "@/features/recap/ShareRecap";
import "@/styles/recap.css";

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="yr-card">
      <div className="yr-body"><div><h1 className="md">{title}</h1>{children}</div></div>
      <button type="button" className="yr-cta" onClick={() => navigate("/")}>{t("Go to Reel")}</button>
    </div>
  );
}

/** La baja del correo anual. El enlace del correo trae hasta aquí y no la aplica
 *  él solo: los lectores de correo abren los enlaces por su cuenta. */
function StopEmails() {
  const pref = useSetPref();
  if (pref.isSuccess) return <Notice title={t("Done. We won't email you your recap again.")} />;
  return (
    <div className="yr-card">
      <div className="yr-body"><div>
        <h1 className="md">{t("Stop getting the yearly recap by email?")}</h1>
        <p className="dim">{t("It arrives once a year. The recap itself will still be here.")}</p>
        {pref.isError && <p role="alert">{t("That didn't go through. Try again.")}</p>}
      </div></div>
      <button type="button" className="yr-cta" disabled={pref.isPending}
        onClick={() => pref.mutate({ type: "year_recap", pref: { inapp: true, email: false } })}>{t("Don't email it to me")}</button>
    </div>
  );
}

function Story({ own, who }: { own: OwnRecap; who: Who }) {
  const { recap } = own;
  const navigate = useNavigate();
  const cards = cardsOf(recap);
  const [i, setI] = useState(0);
  const [sharing, setSharing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const card = cards[i];
  const first = i === 0, last = i === cards.length - 1;
  const go = (d: number) => setI((n) => Math.min(cards.length - 1, Math.max(0, n + d)));

  useEffect(() => {
    if (sharing) return;
    const max = cards.length - 1;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => Math.min(max, n + 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sharing, cards.length]);
  // Quien va con lector de pantalla tiene que enterarse de que la tarjeta cambió.
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, [i, sharing]);

  if (sharing) return <ShareRecap recap={recap} who={who} token={own.token} options={own.options} onClose={() => setSharing(false)} />;

  const short = cards[0] === "short";
  return (
    <div className="yr-card" data-tint={CARD_TINT[card]} data-solid={CARD_TINT[card] ? "" : undefined}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from) return;
        const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      }}>
      <div className="yr-progress" aria-hidden>{cards.map((k, j) => <i key={k} data-on={j <= i || undefined} />)}</div>
      <div className="yr-top"><span>Reel {recap.year}</span>
        <button type="button" className="yr-x" aria-label={t("Close")} onClick={() => navigate("/")}><X size={22} /></button></div>
      <div className="yr-body" key={card} ref={box} tabIndex={-1} role="group" aria-label={tv("Card {n} of {total}", { n: i + 1, total: cards.length })}>
        <div data-card={card}><RecapCard card={card} recap={recap} who={who} /></div>
      </div>
      {first && !last ? (
        <button type="button" className="yr-cta" onClick={() => go(1)}>{short ? t("See my profile") : t("recap: Start")}</button>
      ) : last && short ? (
        <button type="button" className="yr-cta" onClick={() => navigate("/")}>{t("See what's on tonight")}</button>
      ) : last ? (
        <div className="yr-actions">
          <button type="button" className="yr-cta" onClick={() => setSharing(true)}>{tv("Share my {year}", { year: recap.year })}</button>
          <div className="yr-two">
            <button type="button" className="yr-ghost" onClick={() => go(-1)}>{t("Previous")}</button>
            <button type="button" className="yr-ghost" onClick={() => setI(0)}>{t("Watch again")}</button>
          </div>
        </div>
      ) : (
        <div className="yr-nav">
          <button type="button" className="yr-round" aria-label={t("Previous")} onClick={() => go(-1)}><ChevronLeft size={22} /></button>
          {PRIVATE_CARDS.has(card)
            ? <span>{t("Only you see this card")}</span>
            : <button type="button" className="yr-text" onClick={() => setSharing(true)}>{t("Share")}</button>}
          <button type="button" className="yr-round solid" aria-label={t("Next")} onClick={() => go(1)}><ChevronRight size={22} /></button>
        </div>
      )}
    </div>
  );
}

export default function RecapPage() {
  const year = Number(useParams().year);
  const [search] = useSearchParams();
  const { profile } = useAuth();
  const q = useYearRecap(year);
  let content: ReactNode = null;
  if (search.get("email") === "off") content = <StopEmails />;
  else if (q.isError) content = <Notice title={t("We couldn't load your recap")}><p className="dim">{t("Check your connection and try again.")}</p></Notice>;
  else if (q.data === null || !Number.isInteger(year)) content = <Notice title={t("There's no recap here yet")}><p className="dim">{t("When yours is ready, you'll find it at this address.")}</p></Notice>;
  else if (q.data && profile) content = <Story own={q.data} who={{ name: profile.display_name, handle: profile.handle }} />;
  return <main className="yr-stage" data-theme="dark">{content}</main>;
}
