// A week's shopping for the recipes at the user's budget, by the weekly rotation (salmon instead of
// chicken at Wednesday and Saturday dinners), less what the user has confirmed they have on hand.
//
// Only a confirmed inventory amount in a unit that converts cleanly is subtracted. Anything unclear
// (no amount, a unit that doesn't convert, or lentils / quinoa, whose recipe amounts are cooked
// weight while food on hand is usually dry) is added in full with a note, never guessed.
// Rice is the same: its recipe amount is cooked weight.

import type { GroceryItem } from "@/lib/nutrition/grocery";
import { newId } from "@/lib/nutrition/store";
import { gramsAvailable, type InventoryItem, type Unit } from "@/lib/nutrition/inventory";
import { ROTATION, SARDINE_CAN_G, type Recipe } from "@/lib/recipes";

type ShopUnit = "g" | "item" | "can" | "ml";
export type ShopLine = { key: string; name: string; qty: number; unit: ShopUnit; note: string };

const ML_PER_TSP = 5;

/** How each recipe ingredient is bought: list name, inventory match, and notes. */
const SHOP: Record<string, { name: string; match: RegExp; note?: string; cooked?: boolean }> = {
  "egg whites": { name: "Eggs", match: /\beggs?\b|egg whites?/i, note: "whites only, or liquid whites" },
  sardines: { name: "Sardines", match: /sardine/i },
  tilapia: { name: "Tilapia", match: /tilapia/i },
  "wild salmon": { name: "Wild salmon", match: /salmon/i },
  "chicken breast": { name: "Chicken breast", match: /chicken breast/i },
  "black lentils": { name: "Black lentils", match: /lentil/i, note: "cooked weight", cooked: true },
  quinoa: { name: "Quinoa", match: /quinoa/i, note: "cooked weight", cooked: true },
  "purple potato": { name: "Purple potatoes", match: /purple potato/i },
  mushrooms: { name: "Mushrooms", match: /mushroom/i },
  spinach: { name: "Spinach", match: /spinach/i },
  "red onion": { name: "Red onion", match: /red onion/i },
  // Not tomato paste, which is its own line.
  "roma tomato": { name: "Roma tomatoes", match: /^(?!.*paste).*tomato/i },
  "basmati rice": { name: "Basmati rice", match: /basmati|^(?!.*cauliflower).*\brice\b/i, note: "cooked weight", cooked: true },
  "tomato paste": { name: "Tomato paste", match: /tomato paste/i },
  avocado: { name: "Avocados", match: /avocado/i, note: "flesh weight" },
  cauliflower: { name: "Cauliflower", match: /cauliflower/i },
  blueberries: { name: "Blueberries", match: /blueberr/i },
  kiwi: { name: "Kiwi", match: /kiwi/i },
  "olive oil": { name: "Olive oil", match: /olive oil/i },
};

/** Seven days of the recipes, salmon swapped in for chicken at the rotation's salmon dinners. */
export function weekShopping(recipes: Recipe[]): ShopLine[] {
  const lines = new Map<string, ShopLine>();
  for (const day of ROTATION) {
    const salmonDinner = day.dinner.startsWith("Salmon");
    for (const r of recipes)
      for (const i of r.ingredients) {
        const name = r.meal === "dinner" && salmonDinner && i.name === "chicken breast" ? "wild salmon" : i.name;
        const spec = SHOP[name];
        if (!spec) continue;
        const [unit, qty]: [ShopUnit, number] =
          i.unit === "g" ? ["g", i.amount] : i.unit === "tsp" ? ["ml", i.amount * ML_PER_TSP] : i.unit === "can" ? ["can", i.amount] : ["item", i.amount];
        const cur = lines.get(name);
        if (cur) cur.qty += qty;
        else lines.set(name, { key: name, name: spec.name, qty, unit, note: spec.note ?? "" });
      }
  }
  // Whole cans, eggs and kiwis; grams and ml rounded up to the next 10.
  return [...lines.values()].map((l) => ({ ...l, qty: l.unit === "g" || l.unit === "ml" ? Math.ceil(l.qty / 10) * 10 : Math.ceil(l.qty) }));
}

/** What the user has of one line, in the line's unit: a number, "unclear", or null (nothing matching). */
export function onHand(line: ShopLine, inventory: InventoryItem[]): number | "unclear" | null {
  const spec = SHOP[line.key];
  const rows = inventory.filter((x) => spec?.match.test(x.name));
  if (!rows.length) return null;
  if (spec.cooked) return "unclear";
  let total = 0;
  for (const x of rows) {
    const have = amountIn(line.unit, x);
    if (have === null) return "unclear";
    total += have;
  }
  return total;
}

function amountIn(unit: ShopUnit, x: InventoryItem): number | null {
  if (x.qty === null || x.unit === null) return null;
  const u: Unit = x.unit;
  if (unit === "g") return u === "item" || u === "can" ? null : gramsAvailable(x);
  if (unit === "ml") return u === "ml" ? x.qty : u === "l" ? x.qty * 1000 : null;
  if (unit === "can") {
    if (u === "can" || u === "item") return x.qty;
    const g = gramsAvailable(x);
    return g === null ? null : g / SARDINE_CAN_G;
  }
  // item: eggs or kiwis
  return u === "item" ? x.qty : u === "dozen" ? x.qty * 12 : null;
}

export type ShopResult = {
  items: GroceryItem[];
  /** New lines on the list. */
  added: ShopLine[];
  /** Recipe lines already on the list, set to this week's amount (never added to). */
  updated: ShopLine[];
  /** Foods already on the list under the user's own entry, or already in the basket: left alone. */
  listed: string[];
  covered: string[];
  unclear: string[];
};

/** A line this feature put on the list (older ones are recognised by their "recipe week" note). */
export const isRecipeItem = (i: GroceryItem) => i.from === "meal" && /recipe week/i.test(i.note);

/**
 * Puts the week's missing amounts on the grocery list without ever duplicating a food:
 *  - a recipe line still to buy is set to this week's amount (several such lines collapse into one);
 *  - a food already on the list some other way (your own item, or one ticked into the basket) is left alone;
 *  - otherwise a new line is added.
 * So tapping again updates the list rather than adding another week.
 */
export function addWeekToGrocery(grocery: GroceryItem[], lines: ShopLine[], inventory: InventoryItem[], label: string, now = Date.now()): ShopResult {
  let items = grocery;
  const res: Omit<ShopResult, "items"> = { added: [], updated: [], listed: [], covered: [], unclear: [] };
  for (const l of lines) {
    const match = SHOP[l.key]?.match ?? new RegExp(`^${l.name}$`, "i");
    const same = items.filter((i) => match.test(i.name));
    const open = same.filter((i) => isRecipeItem(i) && !i.checked);
    const have = onHand(l, inventory);
    let qty = l.qty;
    const notes = [l.note, label];
    if (have === "unclear") {
      notes.unshift("some on hand: check");
    } else if (have !== null) {
      qty = l.unit === "g" || l.unit === "ml" ? Math.ceil((l.qty - have) / 10) * 10 : Math.ceil(l.qty - have);
      notes.unshift(`after ${Math.round(have * 10) / 10}${l.unit === "g" || l.unit === "ml" ? ` ${l.unit}` : ""} on hand`);
    }
    if (qty <= 0) {
      // Enough on hand: an old recipe line for it is no longer needed.
      items = items.filter((i) => !open.includes(i));
      res.covered.push(l.name);
      continue;
    }
    if (have === "unclear") res.unclear.push(l.name);
    const fresh: GroceryItem = { id: newId(), name: l.name, qty, unit: l.unit, checked: false, note: notes.filter(Boolean).join(" · ").slice(0, 80), from: "meal", addedAt: now };
    const line = { ...l, qty };
    if (open.length) {
      const at = items.indexOf(open[0]);
      items = items.flatMap((i, k) => (k === at ? [{ ...fresh, id: i.id, addedAt: i.addedAt }] : open.includes(i) ? [] : [i]));
      res.updated.push(line);
    } else if (same.length) {
      res.listed.push(l.name);
    } else {
      items = [...items, fresh].slice(0, 200);
      res.added.push(line);
    }
  }
  return { items, ...res };
}

export const shopText = (l: Pick<ShopLine, "qty" | "unit">) =>
  l.unit === "g" ? `${l.qty.toLocaleString()} g` : l.unit === "ml" ? `${l.qty} ml` : l.unit === "can" ? `${l.qty} can${l.qty === 1 ? "" : "s"}` : `${l.qty}`;
