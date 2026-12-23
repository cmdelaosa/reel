import { useState } from "react";
import { X } from "lucide-react";
import type { Recap, ShareOption, ShareOptions } from "@/domain/yearRecap";
import { t } from "@/lib/i18n";
import { useShareRecap, useUnshareRecap } from "@/lib/yearRecap";
import { linkImage, storyImage } from "@/features/recap/recapImage";
import type { Who } from "@/features/recap/recapText";

const OPTIONS: readonly [ShareOption, string, string][] = [
  ["titles", "Series, films and games", "The titles, their covers and what you imported"],
  ["amounts", "Hours and episodes", "How much you watched this year"],
  ["ratings", "My ratings", "And where you stray from the rest"],
  ["days", "My grid of days", "On which dates you watched something"],
  ["schedule", "My schedule", "The day of the week and the time you watch things"],
];

/** Elegir qué se ve y crear el enlace. Con el enlace ya creado, cada interruptor
 *  se aplica al momento: nadie tiene que acordarse de guardar para dejar de
 *  enseñar algo. */
export function ShareRecap({ recap, who, token, options: saved, onClose }: {
  recap: Recap; who: Who; token: string | null; options: ShareOptions; onClose: () => void;
}) {
  const [options, setOptions] = useState(saved);
  const [copied, setCopied] = useState(false);
  const share = useShareRecap(recap.year);
  const unshare = useUnshareRecap(recap.year);
  const busy = share.isPending || unshare.isPending;
  const url = token ? `${window.location.origin}/r/${token}` : "";
  const shown = url.replace(/^https?:\/\//, "");

  const publish = (next: ShareOptions) =>
    share.mutate({ options: next, token, image: (o) => linkImage(recap, o, who) }, { onError: () => setOptions(options) });
  const toggle = (k: ShareOption) => {
    const next = { ...options, [k]: !options[k] };
    setOptions(next);
    if (token) publish(next);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* portapapeles bloqueado: la dirección está a la vista */ }
  };
  const send = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ url }); } catch { /* cancelado */ }
  };
  const save = async () => {
    const href = URL.createObjectURL(await storyImage(recap, options, who, shown));
    const a = document.createElement("a");
    a.href = href;
    a.download = `reel-${recap.year}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  };

  return (
    <div className="yr-card yr-share">
      <div className="yr-top"><span>{t("Share")}</span>
        <button type="button" className="yr-x" aria-label={t("Close")} onClick={onClose}><X size={22} /></button></div>
      <div className="yr-body"><div>
        <h1 className="md">{t("Choose what they see")}</h1>
        <p className="dim">{t("Anyone with the link can open it, no account needed. Your friends' things never show.")}</p>
        <div>
          {OPTIONS.map(([k, label, sub]) => (
            <button key={k} type="button" role="switch" aria-checked={options[k]} className="yr-switch" disabled={busy} onClick={() => toggle(k)}>
              <span><strong>{t(label)}</strong><small>{t(sub)}</small></span><i />
            </button>
          ))}
        </div>
        {(share.isError || unshare.isError) && <p role="alert">{t("That didn't go through. Try again.")}</p>}
      </div></div>
      {!token ? (
        <button type="button" className="yr-cta" disabled={busy} onClick={() => publish(options)}>{busy ? t("Creating link…") : t("Create link")}</button>
      ) : (
        <div className="yr-actions">
          <div className="yr-url"><span>{shown}</span><button type="button" onClick={copy}>{copied ? t("Copied") : t("Copy")}</button></div>
          <button type="button" className="yr-cta" onClick={send}>{t("Send link")}</button>
          <button type="button" className="yr-ghost" onClick={save}>{t("Save image")}</button>
          <button type="button" className="yr-text" disabled={busy} onClick={() => unshare.mutate(token)}>{t("Turn off link")}</button>
        </div>
      )}
    </div>
  );
}
