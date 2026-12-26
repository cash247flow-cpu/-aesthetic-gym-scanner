// Deficit math (template steps 3 and 4) — run with `npm test`.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as d from "@/lib/deficit";
import { dailyCalories } from "@/lib/macroCalc";

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
beforeEach(() => store.clear());

test("worked example: 180 lb × 10, ate 1,668, burned 500 → 632 kcal, 1.27 lb a week, in band", () => {
  const r = d.deficitFor(dailyCalories(180, "aggressive"), 1668, 500);
  assert.equal(r.dac, 1800);
  assert.equal(r.actual, 1168);
  assert.equal(r.deficit, 632);
  assert.equal(Math.round(r.lbDay * 1000) / 1000, 0.181);
  assert.equal(Math.round(r.lbWeek * 100) / 100, 1.26); // 632 × 7 ÷ 3,500 = 1.264 (the template rounds 0.181 × 7 to 1.27)
  assert.equal(r.band, "in");
});

test("the ×11 version of the example: 1,980 − 1,168 = 812 → 1.62 lb a week", () => {
  const r = d.deficitFor(dailyCalories(180, "conservative"), 1668, 500);
  assert.equal(r.deficit, 812);
  assert.equal(Math.round(r.lbWeek * 100) / 100, 1.62);
});

test("band: under 1, 1–3, over 3 lb a week, with the template's rule for each", () => {
  assert.equal(d.bandOf(0.99), "under");
  assert.equal(d.bandOf(1), "in");
  assert.equal(d.bandOf(3), "in");
  assert.equal(d.bandOf(3.01), "over");
  assert.equal(d.deficitFor(1650, 1650, 0).band, "under"); // no deficit
  assert.equal(d.deficitFor(1650, 1900, 0).deficit, -250); // ate over: a negative deficit, shown as is
  assert.match(d.BAND_RULE.under, /cut 100 kcal of food or add 100 kcal of burn/);
  assert.match(d.BAND_RULE.over, /add 100–200 kcal/);
});

test("planned deficit: eat = DAC − deficit + burn; 500 a day is 1 lb a week", () => {
  assert.equal(d.eatFor(1650, 500, 500), 1650);
  assert.equal(d.eatFor(1650, 700, 500), 1450);
  assert.equal(d.lbPerWeek(500), 1);
  assert.equal(d.lbPerWeek(1500), 3);
});

test("kcal boxes: whole numbers within the typo screen; blank and junk give nothing", () => {
  assert.equal(d.parseKcal("1668", d.KCAL_MAX.eaten), 1668);
  assert.equal(d.parseKcal("0", d.KCAL_MAX.burn), 0);
  for (const bad of ["", " ", "abc", "-5", "99999"]) assert.equal(d.parseKcal(bad, d.KCAL_MAX.eaten), null, bad);
});

test("burn and planned deficit are remembered; bad saved data falls back to 500 / 500", () => {
  assert.deepEqual(d.loadDeficit(), { burn: 500, planned: 500 });
  d.saveDeficit({ burn: 350, planned: 700 });
  assert.deepEqual(d.loadDeficit(), { burn: 350, planned: 700 });
  store.set("ags:macros:deficit", "not json");
  assert.deepEqual(d.loadDeficit(), { burn: 500, planned: 500 });
  store.set("ags:macros:deficit", JSON.stringify({ burn: -1, planned: 99999 }));
  assert.deepEqual(d.loadDeficit(), { burn: 500, planned: 500 });
});
