// Recipes to match the macro calculator: two day plans written for 165 lb —
// 1,650 kcal (aggressive, 165 × 10) and 1,815 kcal (conservative, 165 × 11).
//
// Each ingredient carries the calories and macros listed for it in the owner's recipes, and every
// total shown is added up from those lines, so the numbers always match what is listed. The
// suggested fixes in the original recipes are folded into the ingredient lists.
//
// A few amounts are changed so each day's calories add up to its budget (the owner's choice:
// match calories). A changed line keeps the owner's numbers per gram (or per egg white):
// `resize(line as listed, new amount)`. The listed lines' protein, carbs and fat add up to less
// than their calories (small amounts in vegetables, fruit and lean protein aren't listed), so the
// grams stay below the 40 / 35 / 25 split; the recipes screen shows the difference.
//
// Tomato rice and avocado (the owner's additions, 2026-12-04) have no line in the owner's recipes,
// so their numbers come from USDA FoodData Central (SR Legacy, per 100 g): basmati rice as
// "Rice, white, long-grain, regular, enriched, cooked" (FDC 168878; SR Legacy has no basmati entry),
// "Tomato products, canned, paste, without salt added" (FDC 170459) and "Avocados, raw, all
// commercial varieties" (FDC 171705). Unlike the owner's lines, these list their protein too.
//
// For any other budget the nearest plan is scaled: each amount is multiplied by budget ÷ what the
// plan's ingredients add up to, and rounded to something you can measure (5 g, a whole egg white, half a can,
// half a kiwi, half a teaspoon), and its macros follow the rounded amount.

export type MealKey = "breakfast" | "lunch" | "dinner";
type IngUnit = "g" | "egg white" | "can" | "kiwi" | "tsp";

export type Ingredient = {
  name: string;
  prep?: string;
  amount: number;
  unit: IngUnit;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};
export type Recipe = { meal: MealKey; title: string; style: string; ingredients: Ingredient[]; steps: string[]; why: string };
export type RecipePlan = { kcal: number; label: string; recipes: Recipe[] };
export type Totals = { kcal: number; protein: number; carbs: number; fat: number };

const STEP: Record<IngUnit, number> = { g: 5, "egg white": 1, can: 0.5, kiwi: 0.5, tsp: 0.5 };
/** Drained grams in one can of sardines. */
export const SARDINE_CAN_G = 85;

const ing = (name: string, amount: number, unit: IngUnit, kcal: number, protein: number, carbs: number, fat: number, prep?: string): Ingredient => ({
  name,
  amount,
  unit,
  kcal,
  protein,
  carbs,
  fat,
  ...(prep ? { prep } : {}),
});

/** A line from USDA per-100 g values (see the note above). */
const usda = (name: string, per100: [number, number, number, number], amount: number, prep: string): Ingredient => {
  const [kcal, protein, carbs, fat] = per100.map((v) => (v * amount) / 100);
  return ing(name, amount, "g", kcal, protein, carbs, fat, prep);
};
const RICE: [number, number, number, number] = [130, 2.69, 28.17, 0.28]; // FDC 168878
const TOMATO_PASTE: [number, number, number, number] = [82, 4.32, 18.9, 0.47]; // FDC 170459
const AVOCADO: [number, number, number, number] = [160, 2.0, 8.53, 14.66]; // FDC 171705
const tomatoRice = (riceG: number) => [
  usda("basmati rice", RICE, riceG, "cooked, with the tomato paste"),
  usda("tomato paste", TOMATO_PASTE, 10, "cooked into the rice"),
];
const avocado = (g: number) => usda("avocado", AVOCADO, g, "sliced");

/** The owner's line at a new amount, its calories and macros in proportion. */
const resize = (i: Ingredient, amount: number): Ingredient => {
  const r = amount / i.amount;
  return { ...i, amount, kcal: i.kcal * r, protein: i.protein * r, carbs: i.carbs * r, fat: i.fat * r };
};

const SCRAMBLE_STEPS = [
  "Sauté the red onion and mushrooms in the olive oil, 3–4 min, until soft.",
  "Add the tomato (2 min), then the spinach (1 min) until wilted.",
  "Push the veggies aside and scramble the egg whites in the same pan.",
  "Plate with the sardines, the seared tilapia and the kiwi.",
];

const TOMATO_RICE_STEP =
  "Cook the basmati rice and tomato paste together in the Instant Pot: stir the paste into the water, add the rinsed rice, and cook as you usually cook rice there. Weigh the cooked rice for the bowl (a batch keeps for later lunches).";

const STEW_STEPS = [
  "Sauté the red onion and mushrooms in the sauté oil until soft.",
  "Add the tomato and cook 3–4 min until it breaks down into a sauce.",
  "Add the lentils and a splash of water, then simmer 5 min — this is the stew.",
  "Stir in the spinach at the end until wilted.",
  "Steam the cauliflower and mash it with the mash oil.",
  "Grill the chicken and slice it over the stew. Blueberries on the side.",
];

const PLAN_1650: RecipePlan = {
  kcal: 1650,
  label: "Aggressive budget at 165 lb (165 × 10)",
  recipes: [
    {
      meal: "breakfast",
      title: "Egg White Scramble with Sardines, Tilapia & Veggies",
      style: "Protein-heavy, low-carb",
      ingredients: [
        ing("egg whites", 7, "egg white", 119, 24.5, 0, 0),
        ing("sardines", 1, "can", 150, 18, 0, 9, "drained"),
        resize(ing("tilapia", 60, "g", 65, 13, 0, 2.6, "pan-seared, oil included"), 90),
        ing("mushrooms", 60, "g", 13, 0, 2, 0, "sliced"),
        ing("spinach", 50, "g", 12, 1, 2, 0),
        ing("red onion", 30, "g", 12, 0, 3, 0, "diced"),
        ing("roma tomato", 60, "g", 11, 0, 2, 0, "diced"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "to sauté the veggies"),
        ing("kiwi", 0.5, "kiwi", 21, 0, 5, 0),
      ],
      steps: SCRAMBLE_STEPS,
      why: "Front-loaded protein: egg whites add protein with almost no fat or carbs, and the sardines and tilapia round it out. Low-carb — the carbs come from the veggies and the kiwi.",
    },
    {
      meal: "lunch",
      title: "Salmon & Lentil Bowl with Tomato Rice, Avocado & Roasted Veggies",
      style: "Carb-heavy",
      ingredients: [
        resize(ing("wild salmon", 100, "g", 188, 23, 0, 10, "baked"), 90),
        ing("chicken breast", 50, "g", 83, 16, 0, 1.8, "grilled"),
        ing("black lentils", 120, "g", 132, 10, 22, 0, "cooked"),
        ing("quinoa", 30, "g", 36, 0, 6, 0, "cooked"),
        ...tomatoRice(50),
        ing("mushrooms", 80, "g", 18, 0, 2, 0, "roasted"),
        ing("spinach", 60, "g", 14, 1.5, 2, 0, "wilted"),
        ing("red onion", 40, "g", 16, 0, 4, 0, "roasted"),
        ing("roma tomato", 80, "g", 14, 0, 3, 0, "roasted"),
        avocado(30),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "drizzled"),
        resize(ing("blueberries", 80, "g", 46, 0, 11, 0), 50),
        ing("kiwi", 0.5, "kiwi", 21, 0, 5, 0),
      ],
      steps: [
        TOMATO_RICE_STEP,
        "Roast the mushrooms, red onion and tomato on one sheet pan (200 °C / 400 °F, about 20 min).",
        "Bake the salmon alongside (12–15 min).",
        "Cook the lentils and quinoa; wilt the spinach into the hot lentils at the end.",
        "Grill the chicken and slice it.",
        "Build the bowl: tomato rice, lentils, spinach and quinoa → roasted veg → salmon and chicken → sliced avocado → drizzle the olive oil → blueberries and kiwi.",
      ],
      why: "The carb-heavy meal of the day: tomato rice, lentils, quinoa and fruit carry most of the carbs, the salmon and chicken carry the protein, and the avocado adds fat.",
    },
    {
      meal: "dinner",
      title: "Chicken & Lentil Stew with Cauliflower Mash",
      style: "Medium-carb",
      ingredients: [
        ing("chicken breast", 150, "g", 248, 46, 0, 5, "grilled"),
        ing("black lentils", 80, "g", 88, 6, 14, 0, "cooked"),
        resize(ing("quinoa", 30, "g", 36, 0, 6, 0, "cooked, alongside"), 10),
        ing("cauliflower", 150, "g", 40, 0, 5, 0, "steamed and mashed"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "for the mash"),
        ing("mushrooms", 80, "g", 18, 0, 2, 0, "sliced into the stew"),
        ing("spinach", 60, "g", 14, 1.5, 2, 0, "stirred in at the end"),
        ing("red onion", 40, "g", 16, 0, 4, 0, "stew base"),
        ing("roma tomato", 80, "g", 14, 0, 3, 0, "diced into the stew"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "to sauté"),
        ing("blueberries", 40, "g", 23, 0, 6, 0),
      ],
      steps: STEW_STEPS,
      why: "Medium carbs from the lentils and a little quinoa; cauliflower mash instead of potato keeps carbs lower, and the chicken keeps protein high.",
    },
  ],
};

const PLAN_1815: RecipePlan = {
  kcal: 1815,
  label: "Conservative budget at 165 lb (165 × 11)",
  recipes: [
    {
      meal: "breakfast",
      title: "Egg White Scramble with Mushroom, Spinach, Red Onion & Roma Tomato",
      style: "Protein-heavy, low-carb",
      ingredients: [
        ing("egg whites", 6, "egg white", 102, 21, 0, 0),
        ing("sardines", 1, "can", 150, 18, 0, 9, "drained"),
        resize(ing("tilapia", 80, "g", 87, 17, 0, 3.5, "pan-seared, oil included"), 135),
        ing("mushrooms", 80, "g", 18, 0, 2, 0, "sliced"),
        ing("spinach", 60, "g", 14, 1.5, 2, 0),
        ing("red onion", 40, "g", 16, 0, 4, 0, "diced"),
        ing("roma tomato", 80, "g", 14, 0, 3, 0, "diced"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "to sauté the veggies"),
        ing("kiwi", 0.5, "kiwi", 21, 0, 5, 0),
      ],
      steps: SCRAMBLE_STEPS,
      why: "Front-loaded protein from the egg whites, sardines and tilapia. Still low-carb — the carbs come from the veggies and the kiwi.",
    },
    {
      meal: "lunch",
      title: "Salmon & Lentil Bowl with Tomato Rice, Avocado & Wilted Spinach",
      style: "Carb-heavy",
      ingredients: [
        ing("wild salmon", 120, "g", 225, 28, 0, 12, "baked"),
        ing("black lentils", 150, "g", 165, 12, 27, 0, "cooked"),
        ing("quinoa", 20, "g", 24, 0, 4, 0, "cooked"),
        ...tomatoRice(65),
        ing("mushrooms", 100, "g", 22, 0, 3, 0, "roasted"),
        ing("spinach", 80, "g", 18, 2, 3, 0, "wilted"),
        ing("red onion", 50, "g", 20, 0, 5, 0, "roasted"),
        ing("roma tomato", 100, "g", 18, 0, 4, 0, "roasted"),
        avocado(30),
        resize(ing("blueberries", 100, "g", 57, 0, 14, 0), 80),
        ing("kiwi", 0.5, "kiwi", 21, 0, 5, 0),
      ],
      steps: [
        TOMATO_RICE_STEP,
        "Roast the mushrooms, red onion and tomato on one lined sheet pan (200 °C / 400 °F, about 20 min).",
        "Bake the salmon alongside (12–15 min).",
        "Cook the lentils and quinoa; wilt the spinach into the hot lentils at the end.",
        "Build the bowl: tomato rice, lentils, spinach and quinoa → roasted veg → salmon → sliced avocado → blueberries and kiwi.",
      ],
      why: "The carb-heavy meal of the day: tomato rice, lentils, quinoa and fruit carry most of the carbs. The avocado adds fat; the olive-oil drizzle is left off this bowl.",
    },
    {
      meal: "dinner",
      title: "Chicken & Lentil Stew with Mushroom, Spinach, Onion & Tomato",
      style: "Medium-carb",
      ingredients: [
        resize(ing("chicken breast", 150, "g", 248, 46, 0, 5, "grilled"), 185),
        ing("black lentils", 100, "g", 110, 8, 18, 0, "cooked"),
        ing("cauliflower", 150, "g", 40, 0, 5, 0, "steamed and mashed"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "for the mash"),
        ing("mushrooms", 100, "g", 22, 0, 3, 0, "sliced into the stew"),
        ing("spinach", 80, "g", 18, 2, 3, 0, "stirred in at the end"),
        ing("red onion", 50, "g", 20, 0, 5, 0, "stew base"),
        ing("roma tomato", 100, "g", 18, 0, 4, 0, "diced into the stew"),
        ing("olive oil", 0.5, "tsp", 22, 0, 0, 2.5, "to sauté"),
        resize(ing("blueberries", 50, "g", 28, 0, 7, 0), 60),
      ],
      steps: STEW_STEPS,
      why: "Medium carbs (about a third of the day's) from the lentils; cauliflower mash keeps carbs lower than potato, and the chicken keeps protein high.",
    },
  ],
};

export const PLANS: RecipePlan[] = [PLAN_1650, PLAN_1815];

/** The weekly rotation of protein sources (the same for both plans). */
export const ROTATION: { day: string; breakfast: string; lunch: string; dinner: string }[] = [
  ["Mon", "Chicken + lentils"],
  ["Tue", "Chicken + lentils"],
  ["Wed", "Salmon + lentils"],
  ["Thu", "Chicken + lentils"],
  ["Fri", "Chicken + lentils"],
  ["Sat", "Salmon + lentils"],
  ["Sun", "Chicken + lentils"],
].map(([day, dinner]) => ({ day, breakfast: "Egg whites + sardines + tilapia", lunch: "Salmon + chicken + lentils", dinner }));
export const ROTATION_NOTE =
  "Salmon 2–3 times a week, sardines every day at breakfast, tilapia and chicken as the lean proteins, lentils at lunch and dinner. On salmon dinners, swap the chicken for the same weight of salmon (its macros differ from the numbers shown).";

/** The plan written for the budget nearest this one. */
export const nearestPlan = (kcal: number) => PLANS.reduce((best, p) => (Math.abs(p.kcal - kcal) < Math.abs(best.kcal - kcal) ? p : best));

const roundTo = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** One ingredient scaled by `factor`, rounded to a measurable amount, macros following the amount. */
export function scaleIngredient(i: Ingredient, factor: number): Ingredient {
  if (factor === 1) return i;
  const amount = roundTo(i.amount * factor, STEP[i.unit]);
  const r = amount / i.amount;
  return { ...i, amount, kcal: i.kcal * r, protein: i.protein * r, carbs: i.carbs * r, fat: i.fat * r };
}

export type ScaledPlan = { base: RecipePlan; budget: number; factor: number; recipes: Recipe[] };

/**
 * The recipes for a calorie budget: the nearest plan, as written at its own budget (1,650 or 1,815),
 * otherwise scaled by about budget ÷ what that plan's ingredients add up to, so the day lands on
 * (or as near as measurable amounts allow to) the budget.
 */
export function plansFor(budget: number): ScaledPlan {
  const base = nearestPlan(budget);
  const scaled = (f: number) => base.recipes.map((r) => ({ ...r, ingredients: r.ingredients.map((i) => scaleIngredient(i, f)) }));
  if (budget === base.kcal) return { base, budget, factor: 1, recipes: base.recipes };
  // Rounding to measurable amounts (a half can, a whole egg white) can pull the day off the budget,
  // so try factors near budget ÷ total and keep the one whose rounded day lands closest.
  const start = budget / dayTotals(base.recipes).kcal;
  let best = { factor: start, recipes: scaled(start), off: Infinity };
  for (let k = -60; k <= 60; k++) {
    const f = start * (1 + k / 500);
    const recipes = scaled(f);
    const off = Math.abs(dayTotals(recipes).kcal - budget);
    if (off < best.off - 1e-9 || (Math.abs(off - best.off) < 1e-9 && Math.abs(f - start) < Math.abs(best.factor - start))) best = { factor: f, recipes, off };
  }
  return { base, budget, factor: best.factor, recipes: best.recipes };
}

export function totalsOf(ingredients: Ingredient[]): Totals {
  return ingredients.reduce((t, i) => ({ kcal: t.kcal + i.kcal, protein: t.protein + i.protein, carbs: t.carbs + i.carbs, fat: t.fat + i.fat }), {
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  });
}

export const dayTotals = (recipes: Recipe[]): Totals => totalsOf(recipes.flatMap((r) => r.ingredients));

const FRACTION: Record<string, string> = { "0.5": "½" };
/** 0.5 → "½", 1.5 → "1½", 2 → "2". */
export function formatQty(n: number): string {
  const whole = Math.floor(n);
  const frac = Math.round((n - whole) * 10) / 10;
  const f = frac ? (FRACTION[String(frac)] ?? String(frac).slice(1)) : "";
  return whole ? `${whole}${f}` : f || "0";
}

/** How an ingredient reads in the list, e.g. "60 g mushrooms, sliced", "7 egg whites", "1 can sardines (85 g), drained". */
export function ingredientText(i: Ingredient): string {
  const q = formatQty(i.amount);
  const plural = i.amount > 1;
  const head =
    i.unit === "g"
      ? `${q} g ${i.name}`
      : i.unit === "egg white"
        ? `${q} egg white${plural ? "s" : ""}`
        : i.unit === "can"
          ? `${q} can${plural ? "s" : ""} ${i.name} (${Math.round(i.amount * SARDINE_CAN_G)} g)`
          : i.unit === "kiwi"
            ? `${q} kiwi`
            : `${q} tsp ${i.name}`;
  return i.prep ? `${head}, ${i.prep}` : head;
}

export const MEAL_LABEL: Record<MealKey, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
