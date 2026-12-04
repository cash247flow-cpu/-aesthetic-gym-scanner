// "Use these recipes as my meal plan": the recipes at the user's budget become one phase's
// breakfast, lunch and dinner in the Meal plan, and that phase's targets become the budget's
// macros, in one tap. It goes through the Meal plan's own edit and target-change paths, so each
// meal can be undone or reset there, the target change is logged, and the day's "eaten" ticks
// (keyed by meal slot) are untouched.

import { MEALS, type Food, type FoodKind, type Macros, type MealPhase, type Targets } from "@/lib/meals";
import { setPhaseMeal, type MealContent, type MealEdits } from "@/lib/mealEdits";
import { applyChange, type PlanChange } from "@/lib/planChanges";
import { ingredientText, type Recipe } from "@/lib/recipes";

/** Where each ingredient sits in the plan's protein → fiber → carbs eating order. */
const KIND: Record<string, FoodKind> = {
  "egg whites": "P",
  sardines: "P",
  tilapia: "P",
  "wild salmon": "P",
  "chicken breast": "P",
  mushrooms: "F",
  spinach: "F",
  "red onion": "F",
  "roma tomato": "F",
  cauliflower: "F",
  "olive oil": "F", // cooked with, and eaten with, the veggies
  avocado: "F", // the bowl's fat, eaten with the veggies
  "black lentils": "C",
  quinoa: "C",
  "basmati rice": "C",
  "tomato paste": "C", // cooked into the rice
  "purple potato": "C",
  blueberries: "C",
  kiwi: "C",
};
const ORDER: FoodKind[] = ["P", "F", "C", "note"];

/** A recipe as a Meal plan meal: its title and its ingredients, in PFC order. */
export function recipeContent(r: Recipe): MealContent {
  const foods: Food[] = r.ingredients.map((i) => ({ kind: KIND[i.name] ?? "F", text: ingredientText(i) }));
  foods.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return { title: r.title, foods };
}

export type PlanSwitch = { edits: MealEdits; targets: Targets; change: PlanChange | null };

/** Pure: the meal edits and targets after putting these recipes in one phase's plan. */
export function recipesAsPlan(edits: MealEdits, targets: Targets, phase: MealPhase, recipes: Recipe[], macros: Macros, now = Date.now()): PlanSwitch {
  let next = edits;
  for (const base of MEALS[phase]) {
    const r = recipes.find((x) => x.meal === base.id);
    if (r) next = setPhaseMeal(next, phase, base, recipeContent(r), now);
  }
  const { targets: t, change } = applyChange(targets, phase, macros, "macro-calculator", now);
  return { edits: next, targets: t, change };
}
