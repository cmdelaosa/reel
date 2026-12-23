import type { Env } from "@/worker/steamReturn";

/* `/r/<token>`: el resumen del año que alguien ha compartido.
 *
 * La página es la app de siempre. Lo que hace falta aquí es el título y la
 * imagen ANTES de que corra el JavaScript: WhatsApp, Telegram y compañía leen el
 * HTML tal cual y no ejecutan nada, así que sin esto todos los enlaces se
 * previsualizarían como la portada de Reel.
 *
 * `/r/<token>/og.png` sirve la imagen desde nuestro dominio. La función
 * comprueba en cada petición que el enlace sigue vivo: apagarlo la apaga.
 *
 * Si Supabase no contesta se sirve la página igual, con la cabecera de siempre:
 * peor vista previa, pero el enlace abre. */

const ROUTE = /^\/r\/([A-Za-z0-9_-]{16})(\/og\.png)?\/?$/;

export const isRecapPath = (pathname: string): boolean => pathname.startsWith("/r/");

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Shared { name: string; year: number; lang: string }

const isShared = (x: unknown): x is Shared => {
  const r = x as Partial<Shared> | null;
  return typeof r?.name === "string" && typeof r.year === "number";
};

export function withPreview(html: string, r: Shared, page: string): string {
  const es = r.lang === "es";
  const title = es ? `El ${r.year} de ${r.name} en Reel` : `${r.name}'s ${r.year} on Reel`;
  const about = es ? "Su año en series, cine y juegos." : "A year in series, films and games.";
  const meta: [string, string, string][] = [
    ["name", "description", about],
    ["property", "og:type", "website"],
    ["property", "og:title", title],
    ["property", "og:description", about],
    ["property", "og:url", page],
    ["property", "og:image", `${page}/og.png`],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["name", "twitter:card", "summary_large_image"],
  ];
  const tags = `<title>${escapeHtml(title)}</title>` +
    meta.map(([k, n, v]) => `<meta ${k}="${n}" content="${escapeHtml(v)}" />`).join("");
  return html
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/<meta\s+(?:property="og:[^"]*"|name="description")[^>]*>/g, "")
    // Con función: un «$&» en el nombre de alguien no puede ser una orden.
    .replace("</head>", () => `${tags}</head>`);
}

export async function recapShare(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const [, token, image] = ROUTE.exec(url.pathname) ?? [];
  const base = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const ask = (path: string) =>
    base && token ? fetch(`${base}/functions/v1/year-recap${path}?t=${token}`, { signal: AbortSignal.timeout(4000) }).catch(() => null) : Promise.resolve(null);

  if (image) {
    const res = await ask("/image");
    if (!res?.ok) return new Response("not found", { status: 404 });
    return new Response(res.body, {
      headers: { "content-type": "image/png", "cache-control": "no-store", "x-robots-tag": "noindex" },
    });
  }

  // Sin las cabeceras de quien pide: un If-None-Match traería un 304 sin cuerpo.
  const [res, app] = await Promise.all([ask(""), env.ASSETS.fetch(new Request(request.url))]);
  const shared: unknown = res?.ok ? await res.json().catch(() => null) : null;
  const html = await app.text();
  const headers = new Headers(app.headers);
  // Es de una persona y lo comparte ella: que no acabe en un buscador.
  headers.set("x-robots-tag", "noindex");
  headers.set("cache-control", "no-store");
  for (const h of ["content-length", "etag", "last-modified"]) headers.delete(h);
  return new Response(
    isShared(shared) ? withPreview(html, shared, `${url.origin}/r/${token}`) : html,
    { status: app.status, headers },
  );
}
