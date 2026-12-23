import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { recapEmail, type RecapData } from "./email.ts";
import { getsEmail, MIN_DAYS } from "./recipients.ts";

const d: RecapData = {
  year: 2026,
  totals: { tvMinutes: 3752, movieMinutes: 386, episodes: 94, movies: 3, games: 2 },
  days: { "02-16": "game", "03-29": "movie", "01-19": "tv" },
};

Deno.test("solo recibe correo quien vería el resumen entero", () => {
  const days = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`01-${i + 10}`, "tv" as const]));
  assertEquals(getsEmail({ ...d, days: days(MIN_DAYS) }), true);
  assertEquals(getsEmail({ ...d, days: days(MIN_DAYS - 1) }), false);
  assertEquals(getsEmail({ ...d, days: {} }), false);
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
