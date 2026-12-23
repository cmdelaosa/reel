// year-recap — el resumen del año (0108).
//
//   GET  ?t=<token>        lo que un enlace enseña, sin sesión
//   GET  /image?t=<token>  la vista previa de ese enlace
//   POST /send             calcula y manda el correo; solo con la clave de servicio
//
// SIN LA REJA DE JWT de la plataforma (config.toml), porque quien abre un enlace
// compartido no tiene cuenta. Lo público se apoya en dos cosas: el token son 96
// bits al azar que solo existen si el dueño lo crea, y lo que sale lo decide
// `rpc_shared_recap`, que copia lo elegido en vez de quitar lo que sobra. A
// `anon` no se le concede nada en la base.
//
// `/send` NO acepta destinatarios: van todos los invitados, y a quién le llega
// correo lo decide recipients.ts. Cuerpo en JSON; sin `email: true` no sale nada:
//   { year, refresh, email, again }
//     refresh  vuelve a calcular aunque ya haya foto
//     email    true = mandar; con cualquier otra cosa, solo calcula
//     again    manda aunque ya se hubiera mandado, y es a TODOS otra vez

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { recapEmail, type RecapData } from "./email.ts";
import { importEmail, leadOf } from "./importEmail.ts";
import { activeDays, LANG, mailFor } from "./recipients.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    // no-store: desactivar un enlace tiene que notarse en la siguiente visita.
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });

const TOKEN = /^[A-Za-z0-9_-]{16}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*\/year-recap/, "").replace(/\/+$/, "");

  if (req.method === "GET") {
    const token = url.searchParams.get("t") ?? "";
    if (!TOKEN.test(token)) return json({ error: "not found" }, 404);
    const { data, error } = await admin.rpc("rpc_shared_recap", { p_token: token });
    if (error) return json({ error: "unavailable" }, 500);
    if (!data) return json({ error: "not found" }, 404);
    if (route === "") return json(data);
    if (route === "/image") {
      const file = await admin.storage.from("recaps").download(`${token}.png`);
      if (file.error || !file.data) return json({ error: "not found" }, 404);
      return new Response(file.data, {
        headers: { ...CORS, "content-type": "image/png", "x-content-type-options": "nosniff", "cache-control": "no-store" },
      });
    }
    return json({ error: "not found" }, 404);
  }

  if (req.method !== "POST" || route !== "/send") return json({ error: "not found" }, 404);
  if ((req.headers.get("Authorization") ?? "") !== `Bearer ${serviceKey}`) return json({ error: "unauthorized" }, 401);

  const startedAt = new Date().toISOString();
  // Un cuerpo mal escrito se rechaza y no se toma por vacío: un ensayo con una
  // errata no puede acabar escribiendo a todo el mundo.
  const body = await req.json().catch(() => null) as {
    year?: number; refresh?: boolean; email?: boolean; again?: boolean;
  } | null;
  if (body === null || typeof body !== "object") return json({ error: "body must be JSON" }, 400);
  // En enero el resumen que toca es el del año que acaba de terminar.
  const now = new Date();
  const year = body.year ?? now.getUTCFullYear() - (now.getUTCMonth() === 11 ? 0 : 1);
  const appUrl = (Deno.env.get("APP_URL") ?? "").replace(/\/+$/, "");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  const report: Record<string, string> = {};
  let ok = true;

  // Quien se registró y nunca entró con invitación no tiene Reel que resumir.
  const { data: people, error: pe } = await admin.from("profiles")
    .select("id, handle, created_at").not("invited_at", "is", null).order("created_at");
  if (pe) { report["*"] = pe.message; ok = false; }

  for (const profile of people ?? []) {
    const { handle } = profile;
    const fail = (why: string) => { report[handle] = why; ok = false; };

    const { data: row, error: re } = await admin.from("year_recaps")
      .select("data, emailed_at").eq("user_id", profile.id).eq("year", year).maybeSingle();
    if (re) { fail(re.message); continue; }

    let data = row?.data as RecapData | undefined;
    if (!data || body.refresh) {
      const computed = await admin.rpc("compute_year_recap", { p_user: profile.id, p_year: year });
      if (computed.error || !computed.data) { fail(computed.error?.message ?? "nothing computed"); continue; }
      data = computed.data as RecapData;
      // upsert sin las columnas de compartir: recalcular no toca el enlace.
      const { error } = await admin.from("year_recaps").upsert({ user_id: profile.id, year, data });
      if (error) { fail(error.message); continue; }
    }

    // Se dice también al calcular sin mandar: así se ve antes a quién le va a llegar.
    const kind = mailFor(data, new Date(profile.created_at).getUTCFullYear() === year);
    if (!kind) { report[handle] = `nothing to tell: ${activeDays(data)} days`; continue; }
    if (body.email !== true) { report[handle] = `computed: ${kind}, ${activeDays(data)} days`; continue; }

    // Fila ausente = se manda: es un correo al año y lleva la baja a un toque.
    const { data: pref, error: fe } = await admin.from("notification_prefs")
      .select("email").eq("user_id", profile.id).eq("type", "year_recap").maybeSingle();
    if (fe) { fail(fe.message); continue; }
    if (!(pref?.email ?? true)) { report[handle] = "email off"; continue; }
    if (!resendKey || !from || !appUrl) { fail("RESEND_API_KEY, RESEND_FROM or APP_URL missing"); continue; }

    const { data: auth, error: ae } = await admin.auth.admin.getUserById(profile.id);
    if (ae) { fail(ae.message); continue; }
    const to = auth?.user?.email;
    if (!to) { fail("no address on file"); continue; }

    let mail = recapEmail(data, LANG, appUrl);
    if (kind === "import") {
      const { covers } = leadOf(data.imported!);
      const { data: rated, error: te } = await admin.from("ratings").select("titles!inner(poster_path)")
        .eq("user_id", profile.id).in("titles.poster_path", covers.map((c) => c.poster));
      if (te) { fail(te.message); continue; }
      mail = importEmail(data, LANG, appUrl, rated.length >= covers.length);
    }

    // Se apunta ANTES de mandar: dos ejecuciones a la vez no mandan dos correos.
    let claim = admin.from("year_recaps").update({ emailed_at: new Date().toISOString() })
      .eq("user_id", profile.id).eq("year", year);
    if (!body.again) claim = claim.is("emailed_at", null);
    const claimed = await claim.select("user_id");
    if (claimed.error) { fail(claimed.error.message); continue; }
    if (claimed.data.length === 0) { report[handle] = "already sent"; continue; }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to, ...mail }),
    }).catch(() => null);
    if (res?.ok) { report[handle] = `sent: ${kind}`; continue; }
    fail(`resend ${res?.status ?? "unreachable"}`);
    await admin.from("year_recaps").update({ emailed_at: row?.emailed_at ?? null })
      .eq("user_id", profile.id).eq("year", year);
  }

  await admin.from("job_runs").insert({
    job: "year-recap", started_at: startedAt, finished_at: new Date().toISOString(), ok, summary: { year, ...report },
  }).then(() => {}, () => {});
  return json({ ok, year, report }, ok ? 200 : 502);
});
