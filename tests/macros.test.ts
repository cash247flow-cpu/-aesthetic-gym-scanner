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
  // The owner's additions: tomato rice (cooked together in the Instant Pot) and avocado, in place of the potato.
  assert.ok(lunch.includes("50 g basmati rice, cooked, with the tomato paste"));
  assert.ok(lunch.includes("10 g tomato paste, cooked into the rice"));
  assert.ok(lunch.includes("30 g avocado, sliced"));
  assert.ok(lunch.includes("50 g blueberries"));
  assert.ok(!lunch.some((t) => /potato/.test(t)), "the tomato rice replaces the potato");
  assert.match(p1650.recipes[1].steps.join(" "), /tomato paste together in the Instant Pot/);
  assert.ok(p1650.recipes[2].ingredients.map(r.ingredientText).includes("150 g chicken breast, grilled"), "130 g + 20 g chicken");

  // Every total is the sum of its lines.
  const day = r.dayTotals(p1650.recipes);
  const sum = p1650.recipes.reduce((s, x) => s + r.totalsOf(x.ingredients).kcal, 0);
  assert.equal(day.kcal, sum);
  assert.equal(Math.round(day.kcal), 1650, "the day adds up to its budget");

  const p1815 = r.plansFor(1815);
  assert.equal(p1815.base.kcal, 1815);
  assert.equal(p1815.factor, 1);
  assert.ok(p1815.recipes[0].ingredients.map(r.ingredientText).includes("6 egg whites"));
  assert.equal(Math.round(r.dayTotals(p1815.recipes).kcal), 1815, "the day adds up to its budget");
  // A resized line keeps the owner's numbers per gram: 80 g tilapia at 87 kcal → 135 g at 146.8 kcal.
  const tilapia = p1815.recipes[0].ingredients.find((i) => i.name === "tilapia")!;
  assert.deepEqual([tilapia.amount, Math.round(tilapia.kcal * 10) / 10], [135, 146.8]);
  assert.ok(!p1815.recipes[1].ingredients.some((i) => i.name === "olive oil"), "lunch drizzle trimmed");
  const lunch1815 = p1815.recipes[1].ingredients.map(r.ingredientText);
  for (const t of ["65 g basmati rice, cooked, with the tomato paste", "10 g tomato paste, cooked into the rice", "30 g avocado, sliced", "80 g blueberries"])
    assert.ok(lunch1815.includes(t), t);
  assert.ok(!lunch1815.some((t) => /potato/.test(t)));
  // USDA lines: 65 g cooked rice is 84.5 kcal (130 per 100 g); 30 g avocado is 48 kcal and 4.4 g fat.
  const rice = p1815.recipes[1].ingredients.find((i) => i.name === "basmati rice")!;
  const avo = p1815.recipes[1].ingredients.find((i) => i.name === "avocado")!;
  assert.deepEqual([rice.kcal, avo.kcal, Math.round(avo.fat * 10) / 10], [84.5, 48, 4.4]);
});

test("other budgets scale the nearest plan to land on the budget, in measurable amounts", () => {
  for (const budget of [1300, 1500, 1800, 1980, 2400]) {
    const p = r.plansFor(budget);
    assert.equal(p.base, r.nearestPlan(budget));
    const kcal = r.dayTotals(p.recipes).kcal;
    // Within 1% except at 1,300, where a half can of sardines and the smallest measurable amounts
    // (5 g, 10 g tomato paste) are coarse steps: it lands 2.9% over (1,338 kcal).
    assert.ok(Math.abs(kcal - budget) / budget < (budget === 1300 ? 0.03 : 0.01), `${budget}: ${kcal}`);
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

// ─── A week's shopping ──────────────────────────────────────────────────
import { addWeekToGrocery, onHand, weekShopping } from "@/lib/recipeGrocery";
import type { InventoryItem } from "@/lib/nutrition/inventory";

const inv = (name: string, qty: number | null, unit: InventoryItem["unit"]): InventoryItem => ({ id: name, name, qty, unit, note: "", source: "manual", addedAt: 0 });

test("a week by the rotation: 7 of each day, salmon instead of chicken at the two salmon dinners", () => {
  const lines = new Map(weekShopping(r.plansFor(1650).recipes).map((l) => [l.key, l]));
  assert.deepEqual([lines.get("wild salmon")!.qty, lines.get("wild salmon")!.unit], [930, "g"]); // 7 × 90 lunch + 2 × 150 dinner
  assert.equal(lines.get("chicken breast")!.qty, 1100); // 7 × 50 lunch + 5 × 150 dinner
  assert.deepEqual([lines.get("egg whites")!.qty, lines.get("egg whites")!.unit], [49, "item"]);
  assert.deepEqual([lines.get("sardines")!.qty, lines.get("sardines")!.unit], [7, "can"]);
  assert.equal(lines.get("kiwi")!.qty, 7); // two halves a day
  assert.deepEqual([lines.get("olive oil")!.qty, lines.get("olive oil")!.unit], [70, "ml"]); // 2 tsp a day ≈ 10 ml
  assert.match(lines.get("black lentils")!.note, /cooked weight/);
  // Tomato rice and avocado at lunch, every day; no potato.
  assert.deepEqual([lines.get("basmati rice")!.name, lines.get("basmati rice")!.qty, lines.get("basmati rice")!.note], ["Basmati rice", 350, "cooked weight"]);
  assert.deepEqual([lines.get("tomato paste")!.name, lines.get("tomato paste")!.qty], ["Tomato paste", 70]);
  assert.deepEqual([lines.get("avocado")!.name, lines.get("avocado")!.qty, lines.get("avocado")!.note], ["Avocados", 210, "flesh weight"]);
  assert.equal(lines.get("purple potato"), undefined);
});

test("tomato paste and roma tomatoes are separate foods; rice is not cauliflower rice", () => {
  const lines = weekShopping(r.plansFor(1650).recipes);
  const line = (k: string) => lines.find((l) => l.key === k)!;
  // Tomato paste on hand doesn't count as roma tomatoes, and the other way round.
  assert.equal(onHand(line("roma tomato"), [inv("Tomato paste", 170, "g")]), null);
  assert.equal(onHand(line("tomato paste"), [inv("Roma tomatoes", 500, "g")]), null);
  assert.equal(onHand(line("tomato paste"), [inv("Tomato paste", 170, "g")]), 170);
  // Rice on hand is usually dry, the recipe amount is cooked: flagged, never subtracted.
  assert.equal(onHand(line("basmati rice"), [inv("Basmati rice", 1000, "g")]), "unclear");
  assert.equal(onHand(line("basmati rice"), [inv("Cauliflower rice", 300, "g")]), null);
  // Both tomato lines go on the list; neither is taken for the other.
  const res = addWeekToGrocery([], lines, [], "recipe week 1,650 kcal", 1);
  const names = res.items.map((i) => i.name);
  assert.ok(names.includes("Roma tomatoes") && names.includes("Tomato paste") && names.includes("Basmati rice") && names.includes("Avocados"));
  const again = addWeekToGrocery(res.items, lines, [], "recipe week 1,650 kcal", 2);
  assert.equal(again.items.length, res.items.length, "tapping again doesn't duplicate");
  assert.equal(again.items.filter((i) => /tomato/i.test(i.name)).length, 2);
});

test("food on hand is taken off; unclear amounts are added in full with a note; nothing on hand is untouched", () => {
  const lines = weekShopping(r.plansFor(1650).recipes);
  const have = [
    inv("Eggs", 2, "dozen"), // 24 → 25 more
    inv("Sardines", 10, "can"), // enough → skipped
    inv("Salmon fillet", 1, "lb"), // 454 g → 480 g more
    inv("Black lentils (dry)", 500, "g"), // cooked vs dry → unclear
    inv("Olive oil", 1, "bottle"), // no conversion → unclear
    inv("Spinach", null, null), // no amount → unclear
  ];
  assert.equal(onHand(lines.find((l) => l.key === "tilapia")!, have), null);
  const res = addWeekToGrocery([], lines, have, "recipe week 1,650 kcal", 1);
  const byName = new Map(res.items.map((i) => [i.name, i]));
  assert.equal(byName.get("Eggs")!.qty, 25);
  assert.equal(byName.get("Wild salmon")!.qty, 480);
  assert.ok(!byName.has("Sardines"));
  assert.deepEqual(res.covered, ["Sardines"]);
  assert.deepEqual(res.unclear.sort(), ["Black lentils", "Olive oil", "Spinach"]);
  assert.equal(byName.get("Black lentils")!.qty, 1400);
  assert.match(byName.get("Black lentils")!.note, /check/);
  assert.equal(byName.get("Tilapia")!.qty, 630);
  for (const i of res.items) assert.equal(i.from, "meal");
  // Tapping again updates the same lines to this week's amounts — no duplicates, no second week.
  const again = addWeekToGrocery(res.items, lines, have, "recipe week 1,650 kcal", 2);
  assert.equal(again.items.length, res.items.length);
  assert.equal(again.added.length, 0);
  assert.equal(again.updated.length, res.added.length);
  assert.equal(new Map(again.items.map((i) => [i.name, i])).get("Tilapia")!.qty, 630);
  assert.deepEqual(again.items.map((i) => i.id), res.items.map((i) => i.id)); // same lines, same order
});

test("never duplicates a food already on the list; old duplicate recipe lines collapse into one", () => {
  const lines = weekShopping(r.plansFor(1650).recipes);
  const item = (name: string, extra: Partial<import("@/lib/nutrition/grocery").GroceryItem> = {}) => ({
    id: name + (extra.note ?? "") + (extra.checked ? "x" : ""),
    name,
    qty: 100,
    unit: "g" as const,
    checked: false,
    note: "",
    from: "manual" as const,
    addedAt: 0,
    ...extra,
  });
  const list = [
    item("Salmon fillets"), // the user's own entry, different name
    item("Chicken breast", { checked: true }), // already in the basket
    // Two recipe lines for the same food, as an earlier version could leave after repeated taps.
    item("Tilapia", { from: "meal", note: "recipe week 1,650 kcal", qty: 420 }),
    item("Tilapia", { from: "meal", note: "recipe week 1,815 kcal", qty: 560, unit: "g" }),
    item("Kiwi", { from: "meal", note: "recipe week 1,650 kcal", qty: 7, unit: "item", checked: true }), // in basket
  ];
  const res = addWeekToGrocery(list, lines, [], "recipe week 1,650 kcal", 9);
  const named = (n: string) => res.items.filter((i) => i.name === n);
  assert.equal(named("Wild salmon").length, 0, "the user's Salmon fillets cover it");
  assert.equal(named("Salmon fillets").length, 1);
  assert.equal(named("Chicken breast").length, 1, "basket item left alone, nothing added");
  assert.equal(named("Tilapia").length, 1);
  assert.equal(named("Tilapia")[0].qty, 630);
  assert.equal(named("Kiwi").length, 1);
  assert.deepEqual(res.listed.sort(), ["Chicken breast", "Kiwi", "Wild salmon"]);
  assert.deepEqual(res.updated.map((l) => l.name), ["Tilapia"]);
  // Every food appears at most once.
  for (const l of lines) assert.ok(res.items.filter((i) => SHOP_MATCH(l.name, i.name)).length <= 1, l.name);
});
const SHOP_MATCH = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ─── Recipes as the Meal plan ───────────────────────────────────────────
import { MEALS } from "@/lib/meals";
import { applyEdits, editMeal, isShared, parseEdits, resetMeal, undoMeal, type MealEdits } from "@/lib/mealEdits";
import { recipeContent, recipesAsPlan } from "@/lib/recipeMeals";

test("a recipe becomes a meal in PFC order, within the meal editor's limits", () => {
  for (const plan of r.PLANS)
    for (const x of plan.recipes) {
      const m = recipeContent(x);
      assert.equal(m.title, x.title);
      assert.ok(m.title.length <= 80 && m.foods.length <= 15 && m.foods.every((f) => f.text.length <= 120));
      const kinds = m.foods.map((f) => f.kind).join("");
      assert.match(kinds, /^P+F+C+$/, `${x.title}: ${kinds}`);
    }
  assert.equal(recipeContent(r.plansFor(1650).recipes[0]).foods[0].text, "7 egg whites");
});

test("one tap: this phase's three meals become the recipes and its targets the budget; the other phase is untouched", () => {
  const p = r.plansFor(1815);
  const out = recipesAsPlan({}, DEFAULT_TARGETS, "phase2", p.recipes, { protein: 182, carbs: 159, fat: 50 }, 5);
  const phase2 = applyEdits("phase2", MEALS.phase2, out.edits);
  assert.deepEqual(phase2.map((m) => m.title), p.recipes.map((x) => x.title));
  assert.ok(phase2.every((m) => m.edited && m.canUndo));
  const current = applyEdits("current", MEALS.current, out.edits);
  assert.deepEqual(current.map((m) => m.title), MEALS.current.map((m) => m.title));
  assert.deepEqual(out.targets.phase2, { protein: 182, carbs: 159, fat: 50 });
  assert.deepEqual(out.targets.current, DEFAULT_TARGETS.current);
  assert.equal(out.change?.origin, "macro-calculator");
  assert.deepEqual(Object.keys(out.edits).sort(), ["breakfast:phase2", "dinner:phase2", "lunch:phase2"]);
  // Stored and read back (the format older edits use still parses too).
  assert.deepEqual(Object.keys(parseEdits(JSON.parse(JSON.stringify(out.edits)))).sort(), ["breakfast:phase2", "dinner:phase2", "lunch:phase2"]);
  // Both phases can hold different recipe plans.
  const both = recipesAsPlan(out.edits, out.targets, "current", r.plansFor(1650).recipes, { protein: 165, carbs: 144, fat: 46 }, 6);
  assert.equal(applyEdits("current", MEALS.current, both.edits)[0].foods[0].text, "7 egg whites");
  assert.equal(applyEdits("phase2", MEALS.phase2, both.edits)[0].foods[0].text, "6 egg whites");
});

test("a phase's own breakfast wins over the shared one; editing, undo and reset work on it", () => {
  const breakfast = MEALS.current[0];
  const shared: MealEdits = editMeal({}, "current", breakfast, { title: "My shared breakfast", foods: [{ kind: "P", text: "3 eggs" }] }, 1);
  assert.ok(isShared(shared, "phase2", "breakfast"));
  const out = recipesAsPlan(shared, DEFAULT_TARGETS, "current", r.plansFor(1650).recipes, DEFAULT_TARGETS.current, 2);
  assert.ok(!isShared(out.edits, "current", "breakfast"));
  assert.equal(applyEdits("current", MEALS.current, out.edits)[0].title, r.plansFor(1650).recipes[0].title);
  assert.equal(applyEdits("phase2", MEALS.phase2, out.edits)[0].title, "My shared breakfast"); // other phase keeps the shared one
  // Editing now changes the phase's own version, not the shared one.
  const edited = editMeal(out.edits, "current", breakfast, { title: "Tweaked", foods: [{ kind: "P", text: "8 egg whites" }] }, 3);
  assert.equal(edited["breakfast"]!.title, "My shared breakfast");
  assert.equal(edited["breakfast:current"]!.title, "Tweaked");
  // Undo on the recipe version falls back to the shared breakfast it replaced.
  const undone = undoMeal(out.edits, "current", breakfast);
  assert.equal(undone["breakfast:current"], undefined);
  assert.equal(applyEdits("current", MEALS.current, undone)[0].title, "My shared breakfast");
  // Reset goes to the plan's default for this phase.
  assert.equal(applyEdits("current", MEALS.current, resetMeal(out.edits, "current", breakfast, 4))[0].title, breakfast.title);
});
