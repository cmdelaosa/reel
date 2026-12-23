import { describe, expect, it } from "vitest";
import recipients from "../../../supabase/functions/year-recap/recipients.ts?raw";
import {
  busiestWindow, cardsOf, daysInYear, FULL_YEAR_DAYS, MIN_IMPORTED, personaOf, seatRows, wholeDays, yearCells, type Recap, type RecapGenre,
} from "@/domain/yearRecap";

const g = (name: string, share: number): RecapGenre => ({ name, share, shows: [] });
const days = (n: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`01-${String(i + 1).padStart(2, "0")}`, "tv" as const]));
const totals = { tvMinutes: 3752, movieMinutes: 386, episodes: 94, shows: 13, movies: 3, games: 2 };
const imported = { shows: 40, movies: 0, games: 0, genres: { tv: [], movie: [], game: [] }, covers: [] };

describe("cardsOf", () => {
  it("quien solo se mudó tiene la versión corta con lo que trajo, y no un año de ceros", () => {
    expect(cardsOf({ year: 2026, days: days(3), totals, imported })).toEqual(["short", "imported"]);
    expect(cardsOf({ year: 2026, days: {}, imported: { ...imported, shows: 9 } })).toEqual(["short"]);
  });
  it("con un año de verdad, cada tarjeta sale solo si tiene algo que decir", () => {
    const weekdays = [2, 0, 1, 9, 0, 0, 0];
    expect(cardsOf({ year: 2026, days: days(20), totals, weekdays })).toEqual(["cover", "hours", "frames", "rhythm", "final"]);
  });
  it("con todo marcado de golpe hay horas, pero no un día de la semana", () => {
    expect(cardsOf({ year: 2026, days: days(20), totals, weekdays: [0, 0, 0, 0, 0, 0, 0] })).toEqual(["cover", "hours", "frames", "final"]);
  });
  it("cada correo sale con las mismas cifras que su versión de la página", () => {
    expect(recipients).toContain(`MIN_DAYS = ${FULL_YEAR_DAYS};`);
    expect(recipients).toContain(`MIN_IMPORTED = ${MIN_IMPORTED};`);
  });
  it("la de amigos necesita amigos", () => {
    const friends = { count: 0, onlyYou: [{ kind: "tv" as const, name: "A" }], together: [] };
    expect(cardsOf({ year: 2026, days: days(20), friends })).not.toContain("friends");
    expect(cardsOf({ year: 2026, days: days(20), friends: { ...friends, count: 2 } })).toContain("friends");
  });
});

describe("personaOf", () => {
  const of = (genres: RecapGenre[], extra: Partial<Recap> = {}) => personaOf({ year: 2026, genres, ...extra })?.key;
  it("la comedia no tapa a un género que dice más", () => {
    expect(of([g("Comedy", 0.84), g("Talk", 0.436)])).toBe("talk");
    expect(of([g("Comedy", 0.84), g("Talk", 0.1)])).toBe("comedy");
  });
  it("sin nada que destaque, el mando", () => expect(of([g("Drama", 0.3)])).toBe("remote"));
  it("sin series, manda lo que haya", () => {
    expect(of([], { totals: { ...totals, movies: 5 } })).toBe("seat");
    expect(personaOf({ year: 2026, totals: { ...totals, movies: 5 } })).toBeNull();
    expect(of([], { totals: { ...totals, movies: 1, games: 3 } })).toBe("game");
    expect(of([])).toBeUndefined();
  });
});

describe("cuentas", () => {
  it("el año tiene los días que tiene", () => {
    expect(yearCells(2026).flat()).toHaveLength(365);
    expect(yearCells(2028).flat()).toHaveLength(366);
    expect([daysInYear(2026), daysInYear(2028)]).toEqual([365, 366]);
    expect(yearCells(2026, { "02-16": "game" })[1][15].medium).toBe("game");
  });
  it("la franja da la vuelta a medianoche", () => {
    const h = Array(24).fill(0);
    h[21] = 5; h[22] = 16; h[23] = 11; h[0] = 11; h[8] = 10;
    expect(busiestWindow(h)).toMatchObject({ from: 21, total: 53 });
    expect(busiestWindow(Array(24).fill(0))).toBeNull();
  });
  it("los días enteros, como se dicen", () => {
    expect(wholeDays(69 * 60)).toEqual({ n: 3, how: "almost" });
    expect(wholeDays(50 * 60)).toEqual({ n: 2, how: "over" });
    expect(wholeDays(48 * 60)).toEqual({ n: 2, how: "exact" });
    expect(wholeDays(10 * 60)).toBeNull();
  });
  it("hay una butaca por episodio y tantas encendidas como toca", () => {
    for (const [n, on] of [[94, 41], [10, 4], [11, 11], [120, 1], [37, 0]]) {
      const { rows, percent } = seatRows(n, on);
      expect(percent).toBe(false);
      expect(rows.flat()).toHaveLength(n);
      expect(rows.flat().filter(Boolean)).toHaveLength(on);
    }
    expect(seatRows(1000, 436)).toMatchObject({ percent: true });
    expect(seatRows(1000, 436).rows.flat().filter(Boolean)).toHaveLength(44);
  });
});
