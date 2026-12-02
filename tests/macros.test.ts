// Macro calculator and recipes — run with `npm test`.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as c from "@/lib/macroCalc";
import * as r from "@/lib/recipes";
import { applyChange, ORIGIN_LABEL } from "@/lib/planChanges";
import { DEFAULT_TARGETS } from "@/lib/meals";

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
beforeEach(() => store.clear());

test("budget: body weight × 11 (conservative) or × 10 (aggressive)", () => {
  assert.equal(c.dailyCalories(180, "conservative"), 1980);
  assert.equal(c.dailyCalories(180, "aggressive"), 1800);
  assert.equal(c.dailyCalories(165, "aggressive"), 1650);
  assert.equal(c.dailyCalories(165, "conservative"), 1815);
});

test("split 40 / 35 / 25 matches the worked examples (1,980 and 1,650)", () => {
  const g = (kcal: number) => c.splitCalories(kcal).map((b) => [b.label, b.pct, b.kcal, b.grams]);
  assert.deepEqual(g(1980), [
    ["Protein", 40, 792, 198],
    ["Carbs", 35, 693, 173],
    ["Fat", 25, 495, 55],
  ]);
  assert.deepEqual(g(1650), [
    ["Protein", 40, 660, 165],
    ["Carbs", 35, 578, 144],
    ["Fat", 25, 413, 46],
  ]);
  assert.deepEqual(c.asTargets(c.budgetFor(180, "conservative")), { protein: 198, carbs: 173, fat: 55 });
});

test("weight box: lb or kg, comma decimals; blank, text and typos give nothing", () => {
  assert.equal(c.parseWeight("165", "lb"), 165);
  assert.ok(Math.abs(c.parseWeight("75", "kg")! - 165.35) < 0.01);
  assert.equal(c.parseWeight("74,8", "kg") !== null, true);
  for (const bad of ["", " ", "abc", "1650", "16"]) assert.equal(c.parseWeight(bad, "lb"), null, bad);
});

test("the last weight and mode are remembered; bad saved data is ignored", () => {
  assert.equal(c.loadCalc(), null);
  c.saveCalc({ weightLb: 165, mode: "aggressive" });
  assert.deepEqual(c.loadCalc(), { weightLb: 165, mode: "aggressive" });
  store.set("ags:macros:calc", "not json");
  assert.equal(c.loadCalc(), null);
  store.set("ags:macros:calc", JSON.stringify({ weightLb: 5000, mode: "aggressive" }));
  assert.equal(c.loadCalc(), null);
  store.set("ags:macros:calc", JSON.stringify({ weightLb: 170, mode: "??" }));
  assert.deepEqual(c.loadCalc(), { weightLb: 170, mode: "conservative" });
});

test("using the calculator's numbers is a recorded, undoable target change by the user", () => {
  const { targets, change } = applyChange(DEFAULT_TARGETS, "current", c.asTargets(c.budgetFor(165, "aggressive")), "macro-calculator", 1);
  assert.deepEqual(targets.current, { protein: 165, carbs: 144, fat: 46 });
  assert.deepEqual(change?.before, DEFAULT_TARGETS.current);
  assert.equal(change?.origin, "macro-calculator");
  assert.match(ORIGIN_LABEL["macro-calculator"], /by you/);
});

test("plans as written at 1,650 and 1,815, with the fixes folded in and totals added up from the ingredients", () => {
  const p1650 = r.plansFor(1650);
  assert.equal(p1650.base.kcal, 1650);
  assert.equal(p1650.factor, 1);
  const breakfast = p1650.recipes[0].ingredients.map(r.ingredientText);
  assert.ok(breakfast.includes("7 egg whites"), "whole egg dropped for 7 egg whites");
  assert.ok(!breakfast.some((t) => /whole egg/.test(t)));
  const lunch = p1650.recipes[1].ingredients.map(r.ingredientText);
  assert.ok(lunch.includes("50 g chicken breast, grilled"));
  assert.ok(lunch.includes("30 g quinoa, cooked"));
  assert.ok(lunch.includes("½ tsp olive oil, drizzled"), "olive oil trimmed to ½ tsp");
  assert.ok(p1650.recipes[2].ingredients.map(r.ingredientText).includes("150 g chicken breast, grilled"), "130 g + 20 g chicken");

  // Every total is the sum of its lines.
  const day = r.dayTotals(p1650.recipes);
  const sum = p1650.recipes.reduce((s, x) => s + r.totalsOf(x.ingredients).kcal, 0);
  assert.equal(day.kcal, sum);
  assert.equal(Math.round(day.kcal), 1660);

  const p1815 = r.plansFor(1815);
  assert.equal(p1815.base.kcal, 1815);
  assert.equal(p1815.factor, 1);
  assert.ok(p1815.recipes[0].ingredients.map(r.ingredientText).includes("6 egg whites"));
  assert.ok(!p1815.recipes[1].ingredients.some((i) => i.name === "olive oil"), "lunch drizzle trimmed");
});

test("other budgets scale the nearest plan to land on the budget, in measurable amounts", () => {
  for (const budget of [1300, 1500, 1800, 1980, 2400]) {
    const p = r.plansFor(budget);
    assert.equal(p.base, r.nearestPlan(budget));
    const kcal = r.dayTotals(p.recipes).kcal;
    assert.ok(Math.abs(kcal - budget) / budget < 0.05, `${budget}: ${kcal}`);
    for (const i of p.recipes.flatMap((x) => x.ingredients)) {
      const step = i.unit === "g" ? 5 : i.unit === "egg white" ? 1 : 0.5;
      assert.equal(Math.round(i.amount / step) * step, i.amount, `${i.name} ${i.amount}`);
      assert.ok(i.amount >= step);
    }
  }
  assert.equal(r.nearestPlan(1700).kcal, 1650);
  assert.equal(r.nearestPlan(1760).kcal, 1815);
});

test("amounts read naturally", () => {
  assert.equal(r.formatQty(0.5), "½");
  assert.equal(r.formatQty(1.5), "1½");
  assert.equal(r.formatQty(7), "7");
  const can = r.scaleIngredient({ name: "sardines", amount: 1, unit: "can", kcal: 150, protein: 18, carbs: 0, fat: 9, prep: "drained" }, 1.5);
  assert.equal(r.ingredientText(can), "1½ cans sardines (128 g), drained");
  assert.equal(can.kcal, 225);
});

test("'why it works' notes stay to meal structure — no health claims", () => {
  for (const plan of r.PLANS)
    for (const x of plan.recipes) {
      assert.doesNotMatch(x.why, /lycopene|beta-glucan|nitrate|folate|EPA|DHA|omega|quercetin|prebiotic|digestion|heal|boost|burn/i, x.title);
      assert.ok(x.steps.length >= 4);
    }
  assert.doesNotMatch(r.ROTATION_NOTE, /EPA|DHA|omega/);
  assert.equal(r.ROTATION.filter((d) => d.dinner.startsWith("Salmon")).map((d) => d.day).join(","), "Wed,Sat");
});
