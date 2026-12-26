"use client";

import { useEffect, useRef, useState } from "react";
import { AccentLast, TITLE } from "@/components/ui";
import { loadUnit } from "@/components/SetLogger";
import { loadEntries, trendEntries } from "@/lib/bodyLog";
import { fromLb, type Unit } from "@/lib/units";
import { MODE_LABEL, MULTIPLIER, asTargets, budgetFor, loadCalc, parseWeight, saveCalc, type CalcMode } from "@/lib/macroCalc";
import { DEFAULT_TARGETS, PHASES, loadPhase, loadTargets, sameMacros, saveTargets, type MealPhase, type Targets } from "@/lib/meals";
import { applyChange, markUndone, recordChange, undoChange, type PlanChange } from "@/lib/planChanges";
import { loadMealEdits, saveMealEdits, type MealEdits } from "@/lib/mealEdits";
import { recipesAsPlan } from "@/lib/recipeMeals";
import { loadGrocery, saveGrocery } from "@/lib/nutrition/grocery";
import { loadInventory } from "@/lib/nutrition/inventory";
import { addWeekToGrocery, isRecipeItem, shopText, weekShopping, type ShopResult } from "@/lib/recipeGrocery";
import { BAND_RULE, KCAL_MAX, bandOf as bandOfPlanned, deficitFor, eatFor, lbPerWeek, loadDeficit, parseKcal, saveDeficit } from "@/lib/deficit";
import { readToday } from "@/lib/nutrition/today";
import { MEAL_LABEL, ROTATION, ROTATION_NOTE, dayTotals, ingredientText, plansFor, totalsOf, type Recipe, type Totals } from "@/lib/recipes";

const n = (v: number) => Math.round(v).toLocaleString();
const MACRO_TONE = { protein: "text-rose-200", carbs: "text-amber-200", fat: "text-lime-200" } as const;

/** The weight the screen opens with: the last one used here, else the latest body-tracker entry. */
function initialWeight(unit: Unit): string {
  const lb = loadCalc()?.weightLb ?? trendEntries(loadEntries()).slice(-1)[0]?.weightLb;
  return lb ? String(Math.round(fromLb(lb, unit) * 10) / 10) : "";
}

/** Macro calculator (body weight × 11 or × 10, split 40 / 35 / 25) and recipes that match the budget. */
export function MacrosView({ onBack, onMealPlan, onGrocery }: { onBack: () => void; onMealPlan: () => void; onGrocery: () => void }) {
  const [unit] = useState<Unit>(loadUnit);
  const [text, setText] = useState(() => initialWeight(unit));
  const [mode, setMode] = useState<CalcMode>(() => loadCalc()?.mode ?? "conservative");
  const [msg, setMsg] = useState<string | null>(null);
  const [phase] = useState<MealPhase>(loadPhase);
  const weightLb = parseWeight(text, unit);
  const budget = weightLb ? budgetFor(weightLb, mode) : null;
  const shownWeight = text.trim().replace(",", ".");

  function update(nextText: string, nextMode: CalcMode) {
    setText(nextText);
    setMode(nextMode);
    setMsg(null);
    const lb = parseWeight(nextText, unit);
    if (lb) saveCalc({ weightLb: lb, mode: nextMode });
  }

  // The same path as typing targets in the Meal plan: saved only on this tap, recorded, undoable there.
  function useAsTargets() {
    if (!budget) return;
    const targets = loadTargets();
    const { targets: all, change } = applyChange(targets, phase, asTargets(budget), "macro-calculator");
    if (!change) return setMsg(`These are already your ${PHASES[phase].label} targets.`);
    const isDefault = (Object.keys(all) as MealPhase[]).every((p) => sameMacros(all[p], DEFAULT_TARGETS[p]));
    saveTargets(isDefault ? null : (all as Targets));
    recordChange(change);
    setMsg(`Saved as your ${PHASES[phase].label} targets. You can undo this in the Meal plan.`);
  }

  return (
    <section className="mt-2">
      <button type="button" onClick={onBack} className="text-sm text-zinc-400">
        ← Back
      </button>
      <h1 className={`${TITLE} mt-2`}>
        <AccentLast text="Macros & recipes" />
      </h1>
      <p className="mt-1 text-sm text-zinc-400">Your daily calorie budget from body weight, split into protein, carbs and fat, with recipes to match.</p>

      <section aria-label="Macro calculator" className="mt-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p className="font-semibold">Calculate your calorie budget</p>
        <label className="mt-3 block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Body weight ({unit})</span>
          <input
            inputMode="decimal"
            aria-label={`Body weight in ${unit}`}
            value={text}
            placeholder={unit === "kg" ? "e.g. 75" : "e.g. 165"}
            onChange={(e) => update(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6), mode)}
            className="mt-1 h-11 w-full rounded-lg bg-zinc-800 px-3 text-base tabular-nums text-zinc-100 focus:outline-none focus:ring-2 focus:ring-lime-400"
          />
        </label>
        {text.trim() !== "" && !weightLb && <p className="mt-1 text-xs text-amber-300">Check the number — that doesn&apos;t look like a body weight in {unit}.</p>}

        <div role="group" aria-label="Calorie budget" className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-zinc-800 p-1">
          {(["conservative", "aggressive"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => update(text, m)}
              className={`h-10 rounded-lg text-sm font-semibold transition ${mode === m ? "bg-zinc-100 text-zinc-900" : "text-zinc-400 hover:text-zinc-100"}`}
            >
              {MODE_LABEL[m]} · ×{MULTIPLIER[m]}
            </button>
          ))}
        </div>

        {budget ? (
          <>
            <p aria-label="Daily calories" className="mt-4 text-3xl font-bold tabular-nums">
              {n(budget.kcal)} <span className="text-base font-semibold text-zinc-400">kcal a day</span>
            </p>
            <p className="text-xs text-zinc-500">
              {unit === "kg" ? `${shownWeight} kg = ${Math.round(budget.weightLb * 10) / 10} lb; ` : ""}
              {Math.round(budget.weightLb * 10) / 10} × {MULTIPLIER[mode]}
            </p>
            <table aria-label="Macro split" className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="py-1 text-left font-semibold">Macro</th>
                  <th className="py-1 text-right font-semibold">%</th>
                  <th className="py-1 text-right font-semibold">kcal</th>
                  <th className="py-1 text-right font-semibold">Grams/day</th>
                </tr>
              </thead>
              <tbody>
                {budget.buckets.map((b) => (
                  <tr key={b.key} className="border-t border-zinc-800">
                    <td className={`py-1.5 font-semibold ${MACRO_TONE[b.key]}`}>{b.label}</td>
                    <td className="py-1.5 text-right tabular-nums text-zinc-400">{b.pct}%</td>
                    <td className="py-1.5 text-right tabular-nums">{n(b.kcal)}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{b.grams} g</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button
              type="button"
              onClick={useAsTargets}
              className="mt-3 h-11 w-full rounded-xl bg-lime-400 text-sm font-semibold text-zinc-950 transition hover:bg-lime-300 active:scale-[0.98]"
            >
              Use as my {PHASES[phase].label} targets
            </button>
            {msg && (
              <p role="status" className="mt-2 text-sm text-zinc-300">
                {msg}{" "}
                <button type="button" onClick={onMealPlan} className="font-semibold text-lime-300/90 hover:text-lime-200">
                  Open Meal plan →
                </button>
              </p>
            )}
            <p className="mt-2 text-xs text-zinc-500">
              Nothing changes until you tap the button. Meal plan carbs are net carbs (total minus fiber), as Cronometer tracks
              them. This is a rule of thumb from body weight, not medical advice.
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-zinc-400">Enter your weight to see your budget and the recipes to match.</p>
        )}
      </section>

      {budget && <DeficitCard dac={budget.kcal} />}

      {budget && <RecipesFor budget={budget.kcal} target={asTargets(budget)} phase={phase} onGrocery={onGrocery} onMealPlan={onMealPlan} />}
    </section>
  );
}

function macroLine(t: Totals) {
  return `${n(t.kcal)} kcal · ${n(t.protein)} g protein · ${n(t.carbs)} g carbs · ${n(t.fat)} g fat`;
}

function RecipesFor({
  budget,
  target,
  phase,
  onGrocery,
  onMealPlan,
}: {
  budget: number;
  target: { protein: number; carbs: number; fat: number };
  phase: MealPhase;
  onGrocery: () => void;
  onMealPlan: () => void;
}) {
  const plan = plansFor(budget);
  const day = dayTotals(plan.recipes);
  const exact = plan.factor === 1;
  const rows: { label: string; goal: number; actual: number; unit: string }[] = [
    { label: "Calories", goal: budget, actual: day.kcal, unit: "" },
    { label: "Protein", goal: target.protein, actual: day.protein, unit: " g" },
    { label: "Carbs", goal: target.carbs, actual: day.carbs, unit: " g" },
    { label: "Fat", goal: target.fat, actual: day.fat, unit: " g" },
  ];

  return (
    <section aria-label="Recipes" className="mt-6">
      <h2 className="text-xl font-bold">Recipes for {n(budget)} kcal</h2>
      <p className="mt-1 text-sm text-zinc-400">
        {exact
          ? `Written for ${n(plan.base.kcal)} kcal — ${plan.base.label.toLowerCase()}.`
          : `Scaled from the ${n(plan.base.kcal)} kcal plan (${plan.base.label.toLowerCase()}) by ×${plan.factor.toFixed(2)}. Amounts are rounded so you can measure them, and the numbers follow the rounded amounts.`}{" "}
        Protein front-loaded, carb-heavy lunch.
      </p>

      <table aria-label="Day totals" className="mt-3 w-full rounded-xl text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
            <th className="py-1 text-left font-semibold">Day</th>
            <th className="py-1 text-right font-semibold">Budget</th>
            <th className="py-1 text-right font-semibold">Recipes</th>
            <th className="py-1 text-right font-semibold">Diff</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const diff = Math.round(r.actual) - r.goal;
            return (
              <tr key={r.label} className="border-t border-zinc-800">
                <td className="py-1.5 font-semibold">{r.label}</td>
                <td className="py-1.5 text-right tabular-nums text-zinc-400">
                  {n(r.goal)}
                  {r.unit}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {n(r.actual)}
                  {r.unit}
                </td>
                <td className="py-1.5 text-right tabular-nums text-zinc-400">
                  {diff > 0 ? "+" : ""}
                  {n(diff)}
                  {r.unit}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-zinc-500">Recipe numbers are added up from the calories and macros listed for each ingredient.</p>

      {/* Keys are unique among this section's children: a shared key leaves stale copies behind. */}
      <UseAsPlan key={`use-${budget}`} phase={phase} recipes={plan.recipes} target={target} onMealPlan={onMealPlan} />

      <ol className="mt-4 grid grid-cols-1 gap-3">
        {plan.recipes.map((r) => (
          <RecipeCard key={r.meal} recipe={r} />
        ))}
      </ol>

      <section aria-label="Weekly rotation" className="mt-6">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Weekly rotation · proteins</h2>
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="py-1 text-left font-semibold">Day</th>
              <th className="py-1 text-left font-semibold">Breakfast</th>
              <th className="py-1 text-left font-semibold">Lunch</th>
              <th className="py-1 text-left font-semibold">Dinner</th>
            </tr>
          </thead>
          <tbody>
            {ROTATION.map((d) => (
              <tr key={d.day} className="border-t border-zinc-800 align-top">
                <td className="py-1.5 pr-2 font-semibold">{d.day}</td>
                <td className="py-1.5 pr-2 text-zinc-300">{d.breakfast}</td>
                <td className="py-1.5 pr-2 text-zinc-300">{d.lunch}</td>
                <td className={`py-1.5 ${d.dinner.startsWith("Salmon") ? "font-semibold text-orange-200" : "text-zinc-300"}`}>{d.dinner}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-400">{ROTATION_NOTE}</p>
      </section>

      <WeekShopping key={`shop-${budget}`} recipes={plan.recipes} budget={budget} onGrocery={onGrocery} />
    </section>
  );
}

function RecipeCard({ recipe }: { recipe: Recipe }) {
  const t = totalsOf(recipe.ingredients);
  return (
    <li aria-label={MEAL_LABEL[recipe.meal]} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {MEAL_LABEL[recipe.meal]} · {recipe.style}
      </p>
      <p className="mt-0.5 font-semibold">{recipe.title}</p>
      <p className="mt-1 text-xs font-semibold text-lime-200/90">{macroLine(t)}</p>
      <ul className="mt-3 grid gap-1 text-sm">
        {recipe.ingredients.map((i, k) => (
          <li key={k} className="flex justify-between gap-3">
            <span className="text-zinc-200">{ingredientText(i)}</span>
            <span className="shrink-0 tabular-nums text-xs text-zinc-500">{n(i.kcal)} kcal</span>
          </li>
        ))}
      </ul>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-lime-300/90">How to cook it</summary>
        <ol className="mt-2 grid list-decimal gap-1 pl-5 text-sm text-zinc-300">
          {recipe.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </details>
      <p className="mt-2 text-xs text-zinc-400">
        <span className="font-semibold text-zinc-300">Why it works · </span>
        {recipe.why}
      </p>
    </li>
  );
}

/** A week's shopping for these recipes, by the rotation, added to the grocery list on a tap. */
function WeekShopping({ recipes, budget, onGrocery }: { recipes: Recipe[]; budget: number; onGrocery: () => void }) {
  const lines = weekShopping(recipes);
  const [result, setResult] = useState<ShopResult | null>(null);
  const [onList, setOnList] = useState(() => loadGrocery().some((i) => isRecipeItem(i) && !i.checked));
  const statusRef = useRef<HTMLDivElement>(null);

  // The result can land under the tab bar on a phone; bring it into view so the tap is clearly done.
  useEffect(() => {
    if (result) statusRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [result]);

  function add() {
    const r = addWeekToGrocery(loadGrocery(), lines, loadInventory(), `recipe week ${n(budget)} kcal`);
    saveGrocery(r.items);
    setResult(r);
    setOnList(r.items.some((i) => isRecipeItem(i) && !i.checked));
  }

  const parts = result
    ? [
        result.added.length > 0 && `Added ${result.added.length} item${result.added.length === 1 ? "" : "s"}.`,
        result.updated.length > 0 && `Updated ${result.updated.length} item${result.updated.length === 1 ? "" : "s"} already on the list to this week's amounts (not added twice).`,
        result.listed.length > 0 && `Already on your list, left as is: ${result.listed.join(", ")}.`,
        result.covered.length > 0 && `Already on hand: ${result.covered.join(", ")}.`,
        result.unclear.length > 0 && `Full amount, check what you have: ${result.unclear.join(", ")}.`,
      ].filter(Boolean)
    : [];

  return (
    <section aria-label="Shopping for the week" className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <p className="font-semibold">Shopping for the week</p>
      <p className="mt-1 text-xs text-zinc-400">
        Seven days of these recipes by the rotation (salmon at Wednesday and Saturday dinners). Food you&apos;ve confirmed on hand in the
        food coach is taken off; if an amount is unclear, the full amount is added with a note. A food that&apos;s already on your list is
        never added twice.
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold text-lime-300/90">What it adds ({lines.length} foods)</summary>
        <ul className="mt-2 grid gap-1 text-sm">
          {lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-3">
              <span className="text-zinc-200">
                {l.name}
                {l.note && <span className="text-xs text-zinc-500"> · {l.note}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-300">{shopText(l)}</span>
            </li>
          ))}
        </ul>
      </details>
      <button
        type="button"
        onClick={add}
        className="mt-3 h-11 w-full rounded-xl bg-lime-400 text-sm font-semibold text-zinc-950 transition hover:bg-lime-300 active:scale-[0.98]"
      >
        {onList ? "🛒 Update the week on my grocery list" : "🛒 Add the week to my grocery list"}
      </button>
      {result && (
        <div ref={statusRef} role="status" className="mt-2 scroll-mb-28 text-sm text-zinc-300">
          <p>{parts.length ? parts.join(" ") : "Nothing to add."}</p>
          <button type="button" onClick={onGrocery} className="mt-1 font-semibold text-lime-300/90 hover:text-lime-200">
            Open grocery list →
          </button>
        </div>
      )}
    </section>
  );
}

/** Puts these recipes in one phase's Meal plan and sets that phase's targets, in one tap (undoable). */
function UseAsPlan({
  phase,
  recipes,
  target,
  onMealPlan,
}: {
  phase: MealPhase;
  recipes: Recipe[];
  target: { protein: number; carbs: number; fat: number };
  onMealPlan: () => void;
}) {
  const label = PHASES[phase].label;
  const [done, setDone] = useState<{ before: MealEdits; after: MealEdits; change: PlanChange | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  function persistTargets(all: Targets) {
    const isDefault = (Object.keys(all) as MealPhase[]).every((p) => sameMacros(all[p], DEFAULT_TARGETS[p]));
    saveTargets(isDefault ? null : all);
  }

  function apply() {
    const before = loadMealEdits();
    const r = recipesAsPlan(before, loadTargets(), phase, recipes, target);
    saveMealEdits(r.edits);
    if (r.change) {
      persistTargets(r.targets);
      recordChange(r.change);
    }
    setDone({ before, after: r.edits, change: r.change });
    setMsg(
      r.edits === before && !r.change
        ? `These recipes and targets are already your ${label} plan.`
        : `Done — your ${label} breakfast, lunch and dinner are these recipes, and your ${label} targets are ${target.protein} P · ${target.carbs} C · ${target.fat} F g.`,
    );
  }

  function undo() {
    if (!done) return;
    // Only put things back if nothing was changed since, so a later edit is never lost.
    if (JSON.stringify(loadMealEdits()) !== JSON.stringify(done.after)) return setMsg("Your meals have changed since, so this can't be undone here — use Undo or Reset on each meal in the Meal plan.");
    if (done.change) {
      const r = undoChange(loadTargets(), done.change);
      if (!r.ok) return setMsg(r.reason);
      persistTargets(r.targets);
      markUndone(done.change.id);
    }
    saveMealEdits(done.before);
    setDone(null);
    setMsg(`Undone — your previous ${label} meals and targets are back.`);
  }

  return (
    <div aria-label="Use as meal plan" className="mt-4 rounded-2xl border border-lime-400/30 bg-zinc-900 p-4">
      <button
        type="button"
        onClick={apply}
        className="h-11 w-full rounded-xl bg-lime-400 text-sm font-semibold text-zinc-950 transition hover:bg-lime-300 active:scale-[0.98]"
      >
        Use these recipes as my {label} meal plan
      </button>
      <p className="mt-2 text-xs text-zinc-400">
        Puts these three recipes in the Meal plan&apos;s {label} breakfast, lunch and dinner (the other phase keeps its meals) and sets your{" "}
        {label} targets to {target.protein} P · {target.carbs} C · {target.fat} F g. To change the other phase, switch phase in the Meal plan
        first. Today&apos;s eaten ticks stay as they are.
      </p>
      {msg && (
        <div role="status" className="mt-2 text-sm text-zinc-300">
          <p>{msg}</p>
          <p className="mt-1 flex gap-4">
            <button type="button" onClick={onMealPlan} className="font-semibold text-lime-300/90 hover:text-lime-200">
              Open Meal plan →
            </button>
            {done && (done.after !== done.before || done.change) && (
              <button type="button" onClick={undo} className="font-semibold text-zinc-400 hover:text-zinc-200">
                ↶ Undo
              </button>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

const lb2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const BAND_TONE = { under: "text-amber-300", in: "text-lime-300", over: "text-amber-300" } as const;

function KcalBox({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{label}</span>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
        className="mt-1 h-11 w-full rounded-lg bg-zinc-800 px-3 text-base tabular-nums text-zinc-100 focus:outline-none focus:ring-2 focus:ring-lime-400"
      />
      {hint && <span className="mt-0.5 block text-[11px] text-zinc-500">{hint}</span>}
    </label>
  );
}

/** Steps 3 and 4 of the template: the deficit from what was eaten and burned, and a deficit to plan for. */
function DeficitCard({ dac }: { dac: number }) {
  // Today's intake from the food log, meal ticks or a Cronometer import, as a starting value.
  const [logged] = useState(() => {
    const k = Math.round(readToday().intake.totals.kcal);
    return k > 0 ? k : null;
  });
  const [saved] = useState(loadDeficit);
  const [eatenText, setEatenText] = useState(logged !== null ? String(logged) : "");
  const [burnText, setBurnText] = useState(String(saved.burn));
  const [planned, setPlanned] = useState(saved.planned);

  const eaten = parseKcal(eatenText, KCAL_MAX.eaten);
  const burn = parseKcal(burnText, KCAL_MAX.burn);
  const r = eaten !== null && burn !== null ? deficitFor(dac, eaten, burn) : null;
  const planBurn = burn ?? saved.burn;
  const planWeek = lbPerWeek(planned);

  function setBurn(v: string) {
    setBurnText(v);
    const b = parseKcal(v, KCAL_MAX.burn);
    if (b !== null) saveDeficit({ burn: b, planned });
  }
  function stepPlanned(delta: number) {
    const next = Math.min(KCAL_MAX.planned, Math.max(0, planned + delta));
    setPlanned(next);
    saveDeficit({ burn: planBurn, planned: next });
  }

  return (
    <section aria-label="Deficit" className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <p className="font-semibold">Your deficit</p>
      <p className="mt-1 text-xs text-zinc-400">Deficit = {n(dac)} − (eaten − workout burn). Weekly loss = deficit ÷ 3,500 × 7.</p>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <KcalBox
          label="Eaten (kcal)"
          value={eatenText}
          onChange={setEatenText}
          hint={logged !== null ? `From today's log: ${n(logged)}` : "Nothing logged today yet"}
        />
        <KcalBox label="Burn (kcal)" value={burnText} onChange={setBurn} hint="Your workout estimate" />
      </div>
      {((eatenText !== "" && eaten === null) || (burnText !== "" && burn === null)) && (
        <p className="mt-1 text-xs text-amber-300">Check the numbers — that doesn&apos;t look like a day&apos;s calories.</p>
      )}

      {r ? (
        <>
          <table aria-label="Deficit math" className="mt-3 w-full text-sm">
            <tbody>
              <tr>
                <td className="py-1 text-zinc-400">Allotted (DAC)</td>
                <td className="py-1 text-right tabular-nums">{n(r.dac)}</td>
              </tr>
              <tr>
                <td className="py-1 text-zinc-400">Eaten</td>
                <td className="py-1 text-right tabular-nums">{n(r.eaten)}</td>
              </tr>
              <tr>
                <td className="py-1 text-zinc-400">− Workout burn</td>
                <td className="py-1 text-right tabular-nums">{n(r.burn)}</td>
              </tr>
              <tr className="border-t border-zinc-800">
                <td className="py-1 text-zinc-400">Actual calories</td>
                <td className="py-1 text-right tabular-nums">{n(r.actual)}</td>
              </tr>
              <tr>
                <td className="py-1 font-semibold">Deficit</td>
                <td aria-label="Deficit kcal" className="py-1 text-right font-semibold tabular-nums">
                  {n(r.deficit)} kcal
                </td>
              </tr>
            </tbody>
          </table>
          <p aria-label="Weekly loss" className="mt-2 text-2xl font-bold tabular-nums">
            {lb2(r.lbWeek)} <span className="text-base font-semibold text-zinc-400">lb a week</span>
          </p>
          <p className="text-xs text-zinc-500">
            {n(r.deficit)} ÷ 3,500 = {lb2(r.lbDay)} lb a day × 7
          </p>
          <p role="status" className={`mt-1 text-sm ${BAND_TONE[r.band]}`}>
            {BAND_RULE[r.band]}
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-zinc-400">Enter what you ate and burned to see the deficit.</p>
      )}

      <div aria-label="Plan a deficit" role="group" className="mt-4 border-t border-zinc-800 pt-3">
        <p className="text-sm font-semibold">Plan a deficit</p>
        <div className="mt-2 flex items-center gap-2">
          <button type="button" aria-label="Smaller deficit" onClick={() => stepPlanned(-100)} className="h-10 w-12 rounded-lg bg-zinc-800 text-lg font-semibold">
            −
          </button>
          <p aria-label="Planned deficit" className="flex-1 text-center text-lg font-bold tabular-nums">
            {n(planned)} kcal
          </p>
          <button type="button" aria-label="Bigger deficit" onClick={() => stepPlanned(100)} className="h-10 w-12 rounded-lg bg-zinc-800 text-lg font-semibold">
            +
          </button>
        </div>
        <p aria-label="Planned result" className="mt-2 text-sm text-zinc-300">
          Eat {n(eatFor(dac, planned, planBurn))} kcal with a {n(planBurn)} kcal burn → {lb2(planWeek)} lb a week.
        </p>
        <p className={`text-xs ${BAND_TONE[bandOfPlanned(planWeek)]}`}>{BAND_RULE[bandOfPlanned(planWeek)]}</p>
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Arithmetic from your own template, not medical advice. Nothing here changes your targets or meals.
      </p>
    </section>
  );
}
