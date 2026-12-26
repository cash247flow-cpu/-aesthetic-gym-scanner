// Deficit math from the user's macro & deficit template (steps 3 and 4):
//
//   Actual calories = eaten − workout burn
//   Deficit         = daily allotted calories (body weight × 10 or × 11) − actual
//   lb a week       = deficit ÷ 3,500 × 7          target band: 1–3 lb a week
//
// The user's own rule of thumb, shown as arithmetic. It never changes targets or meals by itself.

export const KCAL_PER_LB = 3500;
export const BAND_LB_WEEK = { min: 1, max: 3 } as const;
export const DEFAULT_BURN = 500;
export const DEFAULT_PLANNED = 500;
/** Typo screens for the kcal boxes, not statements about what anyone should eat or burn. */
export const KCAL_MAX = { eaten: 10000, burn: 3000, planned: 3000 } as const;

export type Band = "under" | "in" | "over";
export type DeficitResult = { dac: number; eaten: number; burn: number; actual: number; deficit: number; lbDay: number; lbWeek: number; band: Band };

export const lbPerWeek = (deficit: number) => (deficit / KCAL_PER_LB) * 7;

export function bandOf(lbWeek: number): Band {
  if (lbWeek < BAND_LB_WEEK.min) return "under";
  if (lbWeek > BAND_LB_WEEK.max) return "over";
  return "in";
}

/** Steps 3 and 4 of the template. */
export function deficitFor(dac: number, eaten: number, burn: number): DeficitResult {
  const actual = eaten - burn;
  const deficit = dac - actual;
  const lbWeek = lbPerWeek(deficit);
  return { dac, eaten, burn, actual, deficit, lbDay: deficit / KCAL_PER_LB, lbWeek, band: bandOf(lbWeek) };
}

/** What to eat for a chosen deficit at a given burn: DAC − deficit + burn. */
export const eatFor = (dac: number, plannedDeficit: number, burn: number) => dac - plannedDeficit + burn;

/** The template's rule for each band, quoted rather than advised. */
export const BAND_RULE: Record<Band, string> = {
  under: "Under 1 lb a week. Your rule: cut 100 kcal of food or add 100 kcal of burn.",
  in: "Within your 1–3 lb a week band. Your rule: continue.",
  over: "Over 3 lb a week. Your rule: add 100–200 kcal (protect muscle).",
};

/** Parses a typed whole number of kcal; null when blank, not a number, negative or over the typo screen. */
export function parseKcal(text: string, max: number): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
}

// ─── The burn and planned deficit, so the screen opens where it was left ───
const KEY = "ags:macros:deficit";
export type DeficitSaved = { burn: number; planned: number };

export function loadDeficit(): DeficitSaved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<DeficitSaved> | null;
    const ok = (x: unknown, max: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= max;
    return { burn: ok(v?.burn, KCAL_MAX.burn) ? v!.burn : DEFAULT_BURN, planned: ok(v?.planned, KCAL_MAX.planned) ? v!.planned : DEFAULT_PLANNED };
  } catch {
    return { burn: DEFAULT_BURN, planned: DEFAULT_PLANNED };
  }
}

export function saveDeficit(saved: DeficitSaved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* ignore */
  }
}
