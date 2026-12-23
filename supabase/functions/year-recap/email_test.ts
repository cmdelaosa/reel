import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { recapEmail, type RecapData } from "./email.ts";
import { importEmail } from "./importEmail.ts";
import { mailFor, MIN_DAYS, MIN_IMPORTED } from "./recipients.ts";

const d: RecapData = {
  year: 2026,
  totals: { tvMinutes: 3752, movieMinutes: 386, episodes: 94, movies: 3, games: 2 },
  days: { "02-16": "game", "03-29": "movie", "01-19": "tv" },
};

const days = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`01-${i + 10}`, "tv" as const]));
const cover = (name: string, extra = {}) => ({ kind: "tv" as const, name, poster: `/${name.length}.jpg`, ...extra });
const imported = {
  shows: 68, movies: 2, games: 0,
  genres: { tv: ["Drama", "Action & Adventure", "Sci-Fi & Fantasy"], movie: [], game: [] },
  covers: [cover("Rome", { nameEs: "Roma" }), cover("A <b> & c"), cover("Peli", { kind: "movie" }), cover("Sin", { poster: null })],
};

Deno.test("a cada uno su correo: el del año, el de lo que trajo, o ninguno", () => {
  assertEquals(mailFor({ ...d, days: days(MIN_DAYS), imported }, true), "year");
  assertEquals(mailFor({ ...d, days: days(MIN_DAYS - 1), imported }, true), "import");
  assertEquals(mailFor({ ...d, days: {}, imported }, false), null);
  assertEquals(mailFor({ ...d, days: {}, imported: { ...imported, shows: MIN_IMPORTED - 3 } }, true), null);
  assertEquals(mailFor({ ...d, days: {} }, true), null);
});

Deno.test("el de lo importado habla solo de lo que trajo", () => {
  const m = importEmail({ ...d, imported }, "es", "https://reel", true);
  assertEquals(m.subject, "Te mudaste a Reel con 68 series");
  for (const s of [m.html, m.text]) {
    assertStringIncludes(s, "sobre todo drama, acción y ciencia ficción.");
    assertStringIncludes(s, "en enero de 2028");
    assertStringIncludes(s, "Las que mejor puntuaste");
    assertStringIncludes(s, "https://reel/recap/2026?email=off");
    assert(!/94|69 horas/.test(s), "se cuela algo del año");
  }
  assertEquals(m.html.match(/<img /g)?.length, 2);
  assertStringIncludes(m.html, ">Roma<");
  assertStringIncludes(m.html, "A &lt;b&gt; &amp; c");
});

Deno.test("sin notas no dice que las puntuó, y un género que no conoce no se nombra", () => {
  const games = { shows: 0, movies: 0, games: 12, genres: { tv: [], movie: [], game: ["Shooter"] }, covers: [] };
  assertStringIncludes(importEmail({ ...d, imported }, "es", "https://x", false).text, "Algunas de ellas: Roma");
  const m = importEmail({ ...d, imported: games }, "es", "https://x", false);
  assertEquals(m.subject, "Te mudaste a Reel con 12 juegos");
  assertStringIncludes(m.text, "ya se ve lo que te gusta.\n");
  assert(!m.html.includes("<img"));
  assertStringIncludes(m.html, "font-size:104px");
  assertStringIncludes(importEmail({ ...d, imported: { ...games, games: 1240 } }, "es", "https://x", false).html, "font-size:76px");
});

Deno.test("asunto: lo primero que haya, con su singular", () => {
  assertEquals(recapEmail(d, "es", "https://x").subject, "Tu 2026 en Reel: 69 horas y 94 episodios");
  assertEquals(recapEmail(d, "en", "https://x").subject, "Your 2026 on Reel: 69 hours and 94 episodes");
  const one = { ...d, totals: { tvMinutes: 0, movieMinutes: 0, episodes: 0, movies: 0, games: 1 } };
  assertEquals(recapEmail(one, "es", "https://x").subject, "Tu 2026 en Reel: 1 juego");
  const none = { ...d, totals: { ...one.totals, games: 0 } };
  assertEquals(recapEmail(none, "es", "https://x").subject, "Tu 2026 en Reel");
});

Deno.test("la cuadrícula tiene un hueco por día y enciende los que tocan", () => {
  const { html } = recapEmail(d, "es", "https://x");
  assertEquals(html.match(/<td height="20"/g)?.length, 365);
  assertEquals(html.match(/height="20" bgcolor="#8b7cff"/g)?.length, 1);
  assert(html.length < 60_000, `pesa ${html.length}: Gmail corta a los 102 kB`);
});

Deno.test("lleva el enlace y la baja, también en texto", () => {
  for (const s of [recapEmail(d, "es", "https://reel").html, recapEmail(d, "es", "https://reel").text]) {
    assertStringIncludes(s, "https://reel/recap/2026");
    assertStringIncludes(s, "https://reel/recap/2026?email=off");
  }
});
