// Macro calculator: a daily calorie budget from body weight, split into protein, carbs and fat.
//
//   Conservative: body weight (lb) × 11      Aggressive: body weight (lb) × 10
//   Protein 40% · Carbs 35% · Fat 25% of the calories (4 / 4 / 9 kcal per gram)
//
// The user's own rule of thumb, shown as arithmetic. It never changes the Meal plan targets by
// itself: "Use as my targets" is a tap by the user, recorded and undoable like a typed edit.

import { toLb, type Unit } from "@/lib/units";

export type CalcMode = "conservative" | "aggressive";
export const MULTIPLIER: Record<CalcMode, number> = { conservative: 11, aggressive: 10 };
export const MODE_LABEL: Record<CalcMode, string> = { conservative: "Conservative", aggressive: "Aggressive" };

export type MacroKey = "protein" | "carbs" | "fat";
export const SPLIT: { key: MacroKey; label: string; pct: number; kcalPerGram: number }[] = [
  { key: "protein", label: "Protein", pct: 40, kcalPerGram: 4 },
  { key: "carbs", label: "Carbs", pct: 35, kcalPerGram: 4 },
  { key: "fat", label: "Fat", pct: 25, kcalPerGram: 9 },
];

/** Typo screen for the weight box (lb), not a statement about anyone's body. */
export const WEIGHT_RANGE_LB = { min: 70, max: 600 } as const;

export type Bucket = { key: MacroKey; label: string; pct: number; kcal: number; grams: number };
export type Budget = { weightLb: number; mode: CalcMode; kcal: number; buckets: Bucket[] };

/** The daily calories for a body weight in lb (rounded to whole calories). */
export const dailyCalories = (weightLb: number, mode: CalcMode) => Math.round(weightLb * MULTIPLIER[mode]);

/** Splits a calorie budget 40 / 35 / 25 into calories and grams per macro (both rounded). */
export function splitCalories(kcal: number): Bucket[] {
  return SPLIT.map((s) => {
    const share = (kcal * s.pct) / 100;
    return { key: s.key, label: s.label, pct: s.pct, kcal: Math.round(share), grams: Math.round(share / s.kcalPerGram) };
  });
}

/** Parses a typed weight in the user's unit; null when blank, not a number or outside the typo screen. */
export function parseWeight(text: string, unit: Unit): number | null {
  const n = Number(text.trim().replace(",", "."));
  if (text.trim() === "" || !Number.isFinite(n)) return null;
  const lb = toLb(n, unit);
  return lb >= WEIGHT_RANGE_LB.min && lb <= WEIGHT_RANGE_LB.max ? lb : null;
}

export function budgetFor(weightLb: number, mode: CalcMode): Budget {
  const kcal = dailyCalories(weightLb, mode);
  return { weightLb, mode, kcal, buckets: splitCalories(kcal) };
}

/** The budget as Meal plan targets (grams). */
export const asTargets = (b: Budget) => {
  const g = (k: MacroKey) => b.buckets.find((x) => x.key === k)!.grams;
  return { protein: g("protein"), carbs: g("carbs"), fat: g("fat") };
};

// ─── The last weight and mode used, so the screen opens where it was left ───
const KEY = "ags:macros:calc";
export type CalcSaved = { weightLb: number; mode: CalcMode };

export function loadCalc(): CalcSaved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CalcSaved> | null;
    if (!v || typeof v.weightLb !== "number" || !Number.isFinite(v.weightLb)) return null;
    if (v.weightLb < WEIGHT_RANGE_LB.min || v.weightLb > WEIGHT_RANGE_LB.max) return null;
    return { weightLb: v.weightLb, mode: v.mode === "aggressive" ? "aggressive" : "conservative" };
  } catch {
    return null;
  }
}

export function saveCalc(saved: CalcSaved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* ignore */
  }
}
