import { afterEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../../index.html?raw";
import worker from "@/worker/index";
import { withPreview } from "@/worker/recapShare";

const TOKEN = "k7Qm2x9tVb4L_-aZ";
const shared = { name: "Ana", year: 2026, lang: "es" };
const env = {
  SUPABASE_URL: "https://ref.supabase.co",
  ASSETS: { fetch: () => Promise.resolve(new Response(indexHtml, { headers: { "content-type": "text/html", etag: '"x"' } })) },
};
const get = (path: string) => worker.fetch(new Request(`https://reel.test${path}`), env);
const upstream = (r: () => Response) => vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(r()));

afterEach(() => vi.restoreAllMocks());

describe("/r/<token>", () => {
  it("pone su título y su imagen, y ni uno de los de la portada", async () => {
    const spy = upstream(() => Response.json(shared));
    const res = await get(`/r/${TOKEN}`);
    const html = await res.text();
    expect(spy).toHaveBeenCalledWith(`https://ref.supabase.co/functions/v1/year-recap?t=${TOKEN}`, expect.anything());
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/og:title/g)).toHaveLength(1);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain("<title>El 2026 de Ana en Reel</title>");
    expect(html).toContain(`content="https://reel.test/r/${TOKEN}/og.png"`);
    expect(html).toContain('<div id="root">');
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("etag")).toBeNull();
  });
  it("un nombre no puede escribir HTML ni órdenes de reemplazo", () => {
    const html = withPreview(indexHtml, { ...shared, name: '"><script>$&' }, "https://x/r/t");
    expect(html).not.toContain("<script>$");
    expect(html).toContain("&lt;script&gt;$&amp;");
  });
  it("si el enlace no vive o Supabase no contesta, la página se sirve igual", async () => {
    upstream(() => new Response("{}", { status: 404 }));
    expect(await (await get(`/r/${TOKEN}`)).text()).toBe(indexHtml);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("caído"));
    expect((await get(`/r/${TOKEN}`)).status).toBe(200);
  });
  it("con un token que no lo es no se pregunta nada", async () => {
    const spy = upstream(() => Response.json(shared));
    await get("/r/..%2Fsend");
    await get("/r/corto/og.png");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("/r/<token>/og.png", () => {
  it("sirve la imagen y, sin enlace vivo, un 404", async () => {
    const spy = upstream(() => new Response("png"));
    const res = await get(`/r/${TOKEN}/og.png`);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(spy).toHaveBeenCalledWith(`https://ref.supabase.co/functions/v1/year-recap/image?t=${TOKEN}`, expect.anything());
    vi.restoreAllMocks();
    upstream(() => new Response("{}", { status: 404 }));
    expect((await get(`/r/${TOKEN}/og.png`)).status).toBe(404);
  });
});
