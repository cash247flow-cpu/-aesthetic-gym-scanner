// PACSS behaviour in the real app (synthetic data): units, flagged sets, pain hold, body-entry
// ranges, recovery days, undoable target changes, the data statement and certificate provenance.
import { test, expect, openApp, openWithExampleData, go, EXAMPLE_TODAY } from "./support/test";
import { SESSIONS } from "../lib/programs";

const shot = async (page: import("@playwright/test").Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

test("set logger: switching lb→kg converts what's typed; a set with no reps is flagged", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  const slide = page.locator("[aria-roledescription=slide]").first();
  await slide.getByLabel("Set 1 weight in lb").fill("100");
  await slide.getByLabel("Set 1 reps").fill("10");
  await page.locator('[aria-label="Weight unit"] button:text-is("kg")').click();
  await expect(slide.getByLabel("Set 1 weight in kg")).toHaveValue("45.4");
  await slide.getByLabel("Set 2 weight in kg").fill("50");
  await slide.locator('button[aria-label="Mark set 2 done"]').click();
  await expect(slide.locator("[role=note]")).toContainText("No reps logged");
  const log = await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("ags:log:"))!;
    return JSON.parse(localStorage.getItem(k)!);
  });
  expect(log.unit).toBe("kg");
  await shot(page, "setlogger-kg");
});

test("pain holds workout targets until the user explicitly resumes them (not medical clearance)", async ({ page, context }) => {
  await context.clock.setFixedTime(EXAMPLE_TODAY);
  await openWithExampleData(page);
  // Last Push session: every set at 30 reps, so the normal rule would add weight.
  const names = SESSIONS.push.exercises.flatMap((e) => [e.name, ...(e.substitutes ?? []).map((s) => s.name)]);
  await page.evaluate((list) => {
    const sets = [1, 2, 3].map(() => ({ weight: "60", reps: "30", done: true }));
    for (const n of list) localStorage.setItem(`ags:log:${n}`, JSON.stringify({ date: "2026-10-22", unit: "lb", sets, prevSets: [] }));
    localStorage.removeItem("ags:cronometer"); // no food log → the coach must say nutrition wasn't assessed
  }, names);
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await expect(page.locator("text=/Add weight:/").first()).toBeVisible();

  await openApp(page);
  await page.locator('button:has-text("Your weekly review is ready")').click();
  await page.locator('label:has-text("Pain or a possible injury") input').check();
  await expect(page.locator("text=/Workout targets stop adding weight or reps until you choose to resume them/")).toBeVisible();
  await expect(page.locator('[aria-label="Limits of this data"]')).toContainText("No imported food log this week — nutrition wasn't assessed.");
  await shot(page, "review-pain-limits");

  await openApp(page); // not saved as reviewed — the tick alone is enough
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await expect(page.locator("text=/Holding at last time's numbers/").first()).toBeVisible();
  await expect(page.locator("text=/Add weight:/")).toHaveCount(0);
  await shot(page, "workout-held");

  // Unticking the box doesn't resume anything.
  await openApp(page);
  await page.locator('button:has-text("Your weekly review is ready")').click();
  await page.locator('label:has-text("Pain or a possible injury") input').uncheck();
  await expect(page.locator('[aria-label="Progression hold"]')).toBeVisible();

  // Only the explicit confirmation does — and it says it isn't medical clearance.
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  const hold = page.locator('[aria-label="Progression hold"]').first();
  await hold.locator('button:has-text("Resume progression suggestions")').click();
  await expect(hold.locator('[aria-label="Confirm resuming progression"]')).toContainText("isn't medical clearance");
  await shot(page, "resume-confirm");
  await hold.locator('button:has-text("Keep holding")').click();
  await expect(page.locator("text=/Holding at last time's numbers/").first()).toBeVisible();
  await hold.locator('button:has-text("Resume progression suggestions")').click();
  await hold.locator('button:text-is("Resume suggestions")').click();
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await expect(page.locator("text=/Add weight:/").first()).toBeVisible();
  await expect(page.locator("text=/Holding at last time's numbers/")).toHaveCount(0);
});

test("old set logs with no recorded unit are asked about, never reinterpreted; the answer can be undone", async ({ page }) => {
  await page.goto("/");
  const legacy = JSON.stringify({ date: "2026-10-01", sets: [{ weight: "60", reps: "10", done: true }], prevSets: [] });
  await page.evaluate((v) => {
    localStorage.clear();
    localStorage.setItem("ags:log:Incline Dumbbell Press", v);
  }, legacy);
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  const slide = page.locator("[aria-roledescription=slide]").first();
  const q = slide.locator('[aria-label="Unit of earlier sets"]');
  await expect(q).toContainText("can't tell whether they were lb or kg");
  await expect(slide.locator('button[aria-label^="Previous: 60 (unit unknown)"]')).toBeVisible();
  await expect(slide.locator("text=/Progressive overload/")).toHaveCount(0); // no targets from an unknown unit
  await shot(page, "legacy-unit-question");

  // Switching the toggle doesn't reinterpret the unknown numbers.
  await page.locator('[aria-label="Weight unit"] button:text-is("kg")').click();
  await expect(slide.locator('button[aria-label^="Previous: 60 (unit unknown)"]')).toBeVisible();
  await page.locator('[aria-label="Weight unit"] button:text-is("lb")').click();
  expect(await page.evaluate(() => localStorage.getItem("ags:log:Incline Dumbbell Press"))).toBe(legacy);

  // The user answers: shown converted into the selected unit, with targets; originals kept.
  await q.locator('button:has-text("They were kg")').click();
  await expect(slide.locator('button[aria-label^="Use previous: 132.3 lb for 10 reps"]')).toBeVisible();
  await expect(slide.locator("text=/Progressive overload/")).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:log:Incline Dumbbell Press")!));
  expect(saved.unitAnswer).toMatchObject({ unit: "kg", original: { prevSets: [{ weight: "60", reps: "10", done: true }] } });

  // Undo puts the numbers back exactly and asks again.
  await slide.locator('button:text-is("Undo")').click();
  await expect(slide.locator('button[aria-label^="Previous: 60 (unit unknown)"]')).toBeVisible();
  await expect(q).toBeVisible();
  const undone = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:log:Incline Dumbbell Press")!));
  expect(undone.prevSets).toEqual([{ weight: "60", reps: "10", done: true }]);
  expect(undone.prevUnit).toBeUndefined();
  expect(undone.unitAnswer).toBeUndefined();
});

test("body tracker: an unusual value is questioned first, then kept as typed but left out of trends", async ({ page }) => {
  await openWithExampleData(page);
  await go(page, "Progress", "Body tracker");
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem("ags:body:entries")!).length);
  const before = await count();
  await page.locator('button:has-text("Type it in")').click();
  await page.locator('input[placeholder="0.0"]').fill("1850");
  await page.locator('button:has-text("Save")').last().click();
  await expect(page.getByRole("alert").filter({ hasText: "Weight looks unusual" })).toBeVisible();
  expect(await count()).toBe(before);
  await shot(page, "body-typo");
  // Saving again keeps it exactly as typed, labelled; the latest weight shown ignores it.
  await page.locator('button:has-text("Save")').last().click();
  await expect.poll(count).toBe(before + 1);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:body:entries")!).find((e: { weightLb: number }) => e.weightLb === 1850));
  expect(kept.outOfRange).toEqual(["weightLb"]);
  await expect(page.locator("text=/unusual value, kept as typed/")).toBeVisible();
  await expect(page.locator("text=/Latest 1,?850/")).toHaveCount(0);
});

test("a recovery day pauses the habit streak instead of breaking it", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    const full = { morning: true, pfc: 3, squat: 3, cortisol: true, sleep: [true, true, true] };
    const d = (n: number) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString("en-CA"); };
    localStorage.setItem("ags:habits", JSON.stringify({ [d(3)]: full, [d(2)]: full, [d(1)]: {} }));
  });
  await openApp(page);
  await go(page, "More", "Daily habits");
  await expect(page.locator("text=/day perfect streak/")).toHaveCount(0); // yesterday broke it
  await page.locator('button[aria-label*="revious"]').first().click(); // go to yesterday
  await page.locator('label:has-text("Recovery day") input').check();
  await expect(page.locator("text=/2-day perfect streak/")).toBeVisible();
  await shot(page, "habits-recovery");
});

test("macro target changes are logged and can be undone", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  await page.locator('button:has-text("Edit my targets")').click();
  await page.getByLabel("Protein grams").fill("170");
  await page.locator('button:has-text("Save targets")').click();
  const last = page.locator('[aria-label="Last target change"]');
  await expect(last).toContainText("changed by you");
  await expect(last).toContainText("was 155 P");
  await shot(page, "meals-change");
  await last.locator('button:has-text("Undo")').click();
  await expect(page.locator("[role=status]")).toContainText("previous targets are back");
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:targets"))).toBeNull();
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:plan:changes")!));
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ before: { protein: 155 }, after: { protein: 170 }, origin: "you" });
  expect(log[0].undoneAt).toBeGreaterThan(0);
});

test("data statement lists every destination; certificates say they're self-recorded", async ({ page }) => {
  await openWithExampleData(page);
  await go(page, "More", "Data on this phone");
  const where = page.locator("text=Where your data lives").locator("..");
  for (const s of ["Google Gemini", "NIH label database", "YouTube", "hashed", "Vercel"]) await expect(where).toContainText(s);
  const who = page.locator('[aria-label="Who can see this data"]');
  for (const s of ["one shared passcode", "sees only that phone's data", "sign any device out", "not encryption"]) await expect(who).toContainText(s);

  await go(page, "Progress", "Your wins");
  await page.locator('button:has-text("View certificate")').first().click();
  await page.waitForTimeout(1500);
  await shot(page, "certificate");
  // The provenance line must fit in every size without crowding anything out.
  for (const f of ["Story", "Portrait", "Square"]) {
    await page.locator(`button[aria-pressed]:has-text("${f}")`).click();
    await page.waitForTimeout(1200);
    await expect(page.locator("text=Some content is tight")).toHaveCount(0);
  }
});

test("Habit #4 shows as Sunset Reset; existing ticks and streak carry over", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    const d = (n: number) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString("en-CA"); };
    // History saved under the habit's unchanged id, before the rename.
    localStorage.setItem("ags:habits", JSON.stringify({ [d(3)]: { cortisol: true }, [d(2)]: { cortisol: true }, [d(1)]: { cortisol: true } }));
  });
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=More").dispatchEvent("click");
  await expect(page.locator('button:has-text("Daily habits")')).toContainText("Sunset Reset");
  await expect(page.locator("main")).not.toContainText(/cortisol/i);
  await page.locator('button:has-text("Daily habits")').first().click();
  const card = page.locator("li, section, div").filter({ has: page.locator("text=Sunset Reset") }).filter({ hasText: "Walked after dinner" }).last();
  await expect(card).toContainText("Take a 10–15 minute walk outside after dinner. If conditions are safe and comfortable, finish with a brief barefoot pause on the grass.");
  await expect(card).toContainText("3"); // the streak from saved history
  await expect(page.locator("main")).not.toContainText(/cortisol/i);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("sunset-reset.png"), fullPage: true });
  // Ticking the walk alone completes it today.
  await card.locator('button:has-text("Walked after dinner")').click();
  const today = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:habits")!)[new Date().toLocaleDateString("en-CA")]);
  expect(today).toEqual({ cortisol: true });
});

test("Reverse Crunch (with Ab Mat) can be swapped, and swapped back", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Abs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  const swap = page.locator('button[aria-label="Swap Reverse Crunch (with Ab Mat)"]');
  await swap.scrollIntoViewIfNeeded();
  await swap.click();
  for (const n of ["Hanging Knee Raise", "Captain's Chair Knee Raise", "Decline Reverse Crunch", "Dragon Flag"]) await expect(page.locator(`button:has-text("${n}")`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("reverse-crunch-swap.png"), fullPage: true });
  await page.locator('button:has-text("Hanging Knee Raise")').first().click();
  await expect(page.locator('button[aria-label="Swap Hanging Knee Raise"]')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ags:swaps"))).toContain("Hanging Knee Raise");
  // Swap back to the programmed exercise.
  await page.locator('button[aria-label="Swap Hanging Knee Raise"]').click();
  await page.locator('button:has-text("Reverse Crunch (with Ab Mat)")').last().click();
  await expect(page.locator('button[aria-label="Swap Reverse Crunch (with Ab Mat)"]')).toBeVisible();
});

test("meals: edit, save, undo, reset — and name a meal with nutrition from a Cronometer recipe CSV", async ({ page }) => {
  // Bring a control to mid-screen before tapping, clear of the fixed tab bar.
  const tap = async (l: import("@playwright/test").Locator) => {
    await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await l.click();
  };
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:meals", JSON.stringify({ [new Date().toLocaleDateString("en-CA")]: { lunch: true } }));
  });
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  const lunch = page.locator('li[aria-label="Lunch — best time for psyllium"]');
  await tap(lunch.locator('button:has-text("Edit")'));
  const form = lunch.locator('form[aria-label="Edit Lunch — best time for psyllium"]');
  await form.getByLabel("Meal name").fill("Chicken Rice Bowl");
  await form.getByLabel("Food 1", { exact: true }).fill("200 g chicken breast");
  await tap(form.locator('button:has-text("+ Add food")'));
  const n = await form.locator("ol > li").count();
  await form.getByLabel(`Food ${n}`, { exact: true }).fill("1 lime");
  await form.getByLabel(`Food ${n} type`).selectOption("C");
  await tap(form.getByLabel(`Move food ${n} up`));
  await page.screenshot({ path: test.info().outputPath("meal-editor.png"), fullPage: true });
  await tap(form.locator('button:has-text("Save meal")'));
  await expect(lunch).toContainText("Chicken Rice Bowl");
  await expect(lunch).toContainText("200 g chicken breast");
  await expect(lunch).toContainText("your version");
  await expect(lunch.locator('button:has-text("✓ Eaten")')).toBeVisible(); // today's tick untouched

  // Persisted, and shared with Phase 2 (dinner is not).
  await page.reload();
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  await expect(lunch).toContainText("Chicken Rice Bowl");
  await page.locator('button:has-text("Phase 2")').click();
  await expect(lunch).toContainText("Chicken Rice Bowl");
  await page.locator('button:has-text("Current")').first().click();

  // Undo goes back to the plan's lunch.
  await tap(lunch.locator('button:has-text("Undo")'));
  await expect(lunch).toContainText("Salmon Rice Bowl");
  await expect(lunch).not.toContainText("your version");

  // Name and nutrition for dinner from a Cronometer recipe export (made-up values, real layout).
  const csv = [
    "Food ID,Food Name,Comments,Amount,Energy (kcal),Alcohol (g),Net Carbs (g),Carbs (g),Fiber (g),Fat (g),Protein (g)",
    '1,"Test Tilapia Bowl","","serving  — 900.0g",560.40,0.00,28.20,46.10,17.90,16.60,64.30',
  ].join("\n");
  const dinner = page.locator('li[aria-label="Dinner"]');
  await tap(dinner.locator('button:has-text("Edit")'));
  const dform = dinner.locator("form");
  const before = await dform.locator("ol > li").count();
  await dform.getByLabel("Cronometer recipe file").setInputFiles({ name: "food.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(dform.locator('[aria-label="Cronometer nutrition"] [role=status]')).toContainText("Test Tilapia Bowl");
  await expect(dform.getByLabel("Meal name")).toHaveValue("Test Tilapia Bowl");
  await expect(dform.locator('[aria-label="Cronometer nutrition"]')).toContainText("1 serving (900 g): ≈560 kcal · 64.3 g protein · 28.2 g net carbs · 16.6 g fat · 17.9 g fiber");
  expect(await dform.locator("ol > li").count()).toBe(before); // food list untouched
  await page.screenshot({ path: test.info().outputPath("meal-cronometer.png"), fullPage: true });
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:custom"))).toBeNull(); // nothing saved yet
  await tap(dform.locator('button:has-text("Save meal")'));
  await expect(dinner).toContainText("Test Tilapia Bowl");
  await expect(dinner).toContainText("Cronometer · 1 serving (900 g): ≈560 kcal");

  // Reset to the plan's default.
  await tap(dinner.locator('button:has-text("Edit")'));
  await tap(dinner.locator('button:has-text("Reset to the plan")'));
  await expect(dinner).toContainText("Fish Avocado Rice Bowl");
  await expect(dinner).not.toContainText("Cronometer ·");
});

test("meals: ingredients read from a screenshot only after consent, as a draft to check before Save", async ({ page }) => {
  const tap = async (l: import("@playwright/test").Locator) => {
    await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await l.click();
  };
  const sent: (string | undefined)[] = [];
  await page.route("**/api/read-ingredients", (r) => {
    sent.push(r.request().headers()["x-ai-consent"]);
    // Made-up reply, including junk the client must drop.
    return r.fulfill({ json: { foods: [{ kind: "P", text: "150 g test chicken" }, { kind: "C", text: "1 cup test rice" }, { kind: "X", text: "bad kind" }, { kind: "F", text: "" }] } });
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  const dinner = page.locator('li[aria-label="Dinner"]');
  await tap(dinner.locator('button:has-text("Edit")'));
  const form = dinner.locator("form");
  const before = await form.locator("ol > li").count();
  const shot = { name: "list.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") };

  // Declining sends nothing and leaves the list alone.
  await form.getByLabel("Ingredient screenshot").setInputFiles(shot);
  await expect(page.locator("[aria-labelledby=ai-consent-title]")).toBeVisible();
  await expect(page.locator("[aria-labelledby=ai-consent-title]")).toContainText("ingredient");
  await page.locator('button:has-text("Don\'t send")').click();
  await expect(form.getByLabel("Screenshot reading")).toContainText("Not sent");
  expect(sent).toEqual([]);
  expect(await form.locator("ol > li").count()).toBe(before);

  // Allowing sends it with the consent header; valid rows replace the list as a draft.
  await form.getByLabel("Ingredient screenshot").setInputFiles(shot);
  await page.locator('button:has-text("Send to Gemini")').click();
  await expect(form.getByLabel("Screenshot reading")).toContainText("Read 2 ingredients");
  expect(sent).toEqual(["granted"]);
  await expect(form.locator("ol > li")).toHaveCount(2);
  await expect(form.getByLabel("Food 1", { exact: true })).toHaveValue("150 g test chicken");
  await expect(form.getByLabel("Food 2 type")).toHaveValue("C");
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:custom"))).toBeNull(); // nothing saved yet
  await page.screenshot({ path: test.info().outputPath("meal-screenshot.png"), fullPage: true });

  // Cancel keeps the plan's dinner; reading again and saving keeps the new list.
  await tap(form.locator('button:has-text("Cancel")'));
  await expect(dinner).not.toContainText("test chicken");
  await tap(dinner.locator('button:has-text("Edit")'));
  await form.getByLabel("Ingredient screenshot").setInputFiles(shot);
  await page.locator('button:has-text("Send to Gemini")').click();
  await expect(form.getByLabel("Screenshot reading")).toContainText("Read 2 ingredients");
  await tap(form.locator('button:has-text("Save meal")'));
  await expect(dinner).toContainText("150 g test chicken");
  await expect(dinner).toContainText("your version");
});

test("home shows the persistence quote", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.screenshot({ path: test.info().outputPath("home-quote.png") });
  await expect(page.locator('blockquote[aria-label="Quote"]')).toHaveText(
    "“A river cuts through rock, not because of its power, but because of its persistence.”",
  );
});

test("The Abs session ends with the Cable Oblique Crunch", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Abs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  const oc = page.locator("text=Cable Oblique Crunch").first();
  await oc.scrollIntoViewIfNeeded();
  await expect(oc).toBeVisible();
  await expect(page.locator("text=Abs · Obliques").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("oblique-crunch.png"), fullPage: true });
});

test("Machine Chest Press can be swapped for the Reverse-Seated Machine Dip, and the card stays on screen", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  // The way a person does it: tap the exercise's number, then Swap on its card.
  await page.locator('button[aria-label="Machine Chest Press"]').click();
  await expect(page.locator('button[aria-label="Swap Machine Chest Press"]')).toBeInViewport();
  await page.locator('button[aria-label="Swap Machine Chest Press"]').click();
  await page.locator('button:has-text("Reverse-Seated Machine Dip")').first().click();
  // Regression: a swap used to collapse the exercise area to nothing.
  await expect(page.locator('button[aria-label="Swap Reverse-Seated Machine Dip"]')).toBeInViewport();
  await expect(page.locator("text=Sit backwards on the seat").first()).toBeVisible();
  await expect(page.locator("text=Lower chest fills out").first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ags:swaps"))).toContain("Reverse-Seated Machine Dip");
  await page.screenshot({ path: test.info().outputPath("seated-dip.png") });
});

test("two StairMaster sessions on one day: the second starts fresh and neither overwrites the other", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  // 1) Push day's own StairMaster (40 min, the plan default), marked done inside the lifting workout.
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await page.locator('button[aria-label="Cardio: StairMaster"]').click();
  const liftCardio = page.locator('[aria-roledescription="slide"]').filter({ hasText: "Cardio · after lifting" });
  await liftCardio.locator('button:has-text("Mark done")').click();
  await expect(liftCardio.locator("text=Cardio done")).toBeVisible();
  await page.locator('button:has-text("Back to home")').click();
  // 2) A separate cardio session the same day (e.g. a make-up): it must not open as already done.
  await page.locator('button:text-is("Cardio")').dispatchEvent("click");
  await page.waitForSelector("text=Back to sessions");
  await expect(page.locator("text=Cardio done")).toHaveCount(0);
  await expect(page.getByRole("timer").locator("text=Ready")).toBeVisible();
  await page.locator('button[aria-pressed]:text-is("20")').click();
  await page.locator('button:has-text("Mark done")').click();
  await expect(page.locator("text=Cardio done")).toBeVisible();
  await page.waitForTimeout(1200); // the session records itself shortly after finishing
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:history") ?? "[]") as { session: string; cardioMin: number }[]);
  expect(history.map((h) => [h.session, h.cardioMin]).sort()).toEqual([["Cardio Day", 20], ["Push Day", 40]]);
});

test("Reverse Pec Deck can be swapped for the Single-Arm Cable Rear Delt Raise", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Pull:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await page.locator('button[aria-label="Reverse Pec Deck"]').click();
  await page.locator('button[aria-label="Swap Reverse Pec Deck"]').click();
  for (const n of ["Reverse Cable Crossover", "Single-Arm Cable Rear Delt Raise"]) await expect(page.locator(`button:has-text("${n}")`).first()).toBeVisible();
  await page.locator('button:has-text("Single-Arm Cable Rear Delt Raise")').first().click();
  await expect(page.locator('button[aria-label="Swap Single-Arm Cable Rear Delt Raise"]')).toBeInViewport();
  await expect(page.locator("text=don't squeeze your shoulder blades together").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("rear-delt-swap.png") });
});

test("a missed day can carry a note: added on Home, kept after Skip, shown in that week's review", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-11-18T12:00:00")); // a Wednesday
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:missed:since", JSON.stringify("2026-11-15"));
    localStorage.setItem(
      "ags:schedule:days",
      JSON.stringify({
        "2026-11-15": { choice: "rest", name: "Rest", cardio: null },
        "2026-11-16": { choice: "rest", name: "Rest", cardio: null },
        "2026-11-17": { choice: "push", name: "Chest", cardio: "StairMaster 40 min" },
      }),
    );
  });
  await openApp(page);
  const card = page.locator('section[aria-label="Missed this week"]');
  await expect(card).toContainText("Tue · Chest");
  await expect(card).toContainText("Tue · StairMaster 40 min");
  // One note per day, offered once even though two things were missed that day.
  await expect(card.locator('button[aria-label^="Add a note for"]')).toHaveCount(1);
  await card.locator('button[aria-label^="Add a note for"]').click();
  await card.locator("textarea").fill("Sore after going too heavy on the weights");
  await card.locator('button:has-text("Save note")').click();
  await expect(card).toContainText("📝 Sore after going too heavy on the weights");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:missed:notes")!))).toEqual({ "2026-11-17": "Sore after going too heavy on the weights" });
  await page.screenshot({ path: test.info().outputPath("missed-note.png") });
  // Skipping both items keeps the note; it shows in the week's review.
  page.on("dialog", (d) => d.accept());
  await card.locator('button:has-text("Skip")').first().click();
  await card.locator('button:has-text("Skip")').first().click();
  await expect(card).toHaveCount(0);
  await go(page, "Progress", "Weekly evolution");
  await page.locator('button[aria-label="Next week"]').click();
  await expect(page.locator('[aria-label="Missed-day notes"]')).toContainText("Sore after going too heavy on the weights");
});

test("exercises by muscle: tap a muscle on the body map to list the exercises that train it", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await go(page, "Progress", "Exercises by muscle");
  await expect(page.getByText("Tap a muscle to see the exercises in your program that train it.")).toBeVisible();
  const before = await page.evaluate(() => Object.keys(localStorage).sort());

  // Tap the chest on the figure itself.
  await page.locator('svg [data-muscle="chest"]').first().click();
  await expect(page.locator('ul[aria-label="Muscles"] button[aria-pressed="true"]')).toHaveText("Chest");
  const chest = page.locator('ul[aria-label="Exercises for Chest"]');
  await expect(chest.locator("li").first()).toContainText("Incline Dumbbell Press");
  await expect(chest.locator("li").first()).toContainText("Push · Pump");
  await expect(chest.getByText("Reverse-Seated Machine Dip")).toBeVisible();
  await shot(page, "muscle-explorer-chest");

  // The "How to" opens from the list.
  await chest.getByRole("button", { name: "How to do Incline Dumbbell Press" }).click();
  await expect(page.locator('[aria-label="How to: Incline Dumbbell Press"]')).toBeVisible();
  await page.keyboard.press("Escape");

  // Back muscles work from the name chips too, and helpers are listed separately.
  await page.locator('ul[aria-label="Muscles"] button', { hasText: "Lower back" }).click();
  await expect(page.getByText("No exercise in your program targets this muscle directly.", { exact: false })).toBeVisible();
  await expect(page.locator('ul[aria-label="Helper exercises for Lower back"]')).toContainText("Romanian Deadlift");
  await page.locator('ul[aria-label="Muscles"] button', { hasText: "Inner thighs" }).click();
  await expect(page.locator('ul[aria-label="Exercises for Inner thighs"] li').first()).toContainText("Hip Adduction");
  await expect(page.locator('ul[aria-label="Exercises for Inner thighs"] li').first()).toContainText("Legs · in the plan");

  // Read-only: nothing is stored.
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(before);

  // Male/Female: the figure switches, the choice is remembered, and the Progress map follows it.
  await expect(page.locator('[data-figure="male"]')).toBeVisible();
  await page.locator('[aria-label="Body figure"] button', { hasText: "Female" }).click();
  await expect(page.locator('[data-figure="female"]')).toBeVisible();
  await page.locator('ul[aria-label="Muscles"] button', { hasText: "Glutes" }).click();
  await expect(page.locator('[data-figure="female"] path[data-muscle="glutes"][fill="#c6f432"]').first()).toBeVisible();
  await shot(page, "muscle-explorer-female");
  expect(await page.evaluate(() => localStorage.getItem("ags:body:figure"))).toBe("female");
  await go(page, "Progress");
  await expect(page.locator('[data-figure="female"]')).toBeVisible();
  await expect(page.locator('[aria-label="Body figure"] button[aria-pressed="true"]')).toHaveText("Female");
});

test("training terms: More opens a plain-English glossary of the plan's words", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  const before = await page.evaluate(() => Object.keys(localStorage).sort());
  await go(page, "More", "Training terms");
  await expect(page.getByRole("heading", { name: /Training terms/ })).toBeVisible();
  for (const t of ["True failure", "Drop set", "Double progression", "Progression hold", "Swap"]) await expect(page.getByText(t, { exact: true })).toBeVisible();
  await expect(page.getByText("Used on the last set of Hip Abduction.")).toBeVisible();
  await shot(page, "training-terms");
  await page.getByRole("button", { name: "← Back" }).click();
  await expect(page.getByRole("button", { name: /Training terms/ })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(before);
});

test("exercises by muscle: the figure cycles through muscles until one is tapped; still with reduced motion", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await go(page, "Progress", "Exercises by muscle");
  const label = page.locator("p[data-cycle]");
  await expect(label).toHaveAttribute("data-cycle", "shoulders");
  await expect(page.locator('path[data-muscle="shoulders"][fill="#c6f432"]').first()).toBeVisible();
  const frames: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(1450);
    frames.push((await label.getAttribute("data-cycle")) ?? "");
    await page.screenshot({ path: test.info().outputPath(`cycle-${i}.png`) });
  }
  expect(new Set(frames).size).toBeGreaterThan(2); // it moves on by itself
  // Tapping stops the cycle and shows that muscle's exercises.
  await page.locator('ul[aria-label="Muscles"] button', { hasText: "Biceps" }).click();
  await expect(page.locator("p[data-cycle]")).toHaveCount(0);
  await expect(page.locator('ul[aria-label="Exercises for Biceps"]')).toBeVisible();
  await page.waitForTimeout(1600);
  await expect(page.locator('ul[aria-label="Muscles"] button[aria-pressed="true"]')).toHaveText("Biceps");

  // Reduce motion: no cycling, nothing lit until a tap.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await go(page, "Progress", "Exercises by muscle");
  await expect(page.locator("p[data-cycle]")).toHaveText("Tap any muscle");
  await page.waitForTimeout(1600);
  await expect(page.locator('path[fill="#c6f432"]')).toHaveCount(0);
});

test("antagonist supersets: the More switch pairs opposing muscles on Legs; Push stays straight sets", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  // Off by default: no pairs.
  await page.locator('button[aria-label^="Legs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await expect(page.locator('[aria-label="Superset mode"]')).toHaveCount(0);

  await openApp(page);
  await go(page, "More");
  const sw = page.getByRole("switch", { name: "Supersets" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => localStorage.getItem("ags:superset"))).toBe("on");

  await openApp(page);
  await page.locator('button[aria-label^="Legs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await expect(page.locator('[aria-label="Superset mode"]')).toContainText("2 pairs today");
  const ext = page.locator("[aria-roledescription=slide]", { has: page.locator("h3", { hasText: /^Leg Extension$/ }) });
  await expect(ext.getByText("Superset A1")).toBeAttached();
  await expect(ext.locator('[aria-label="Superset"]')).toContainText("rest 15–30s and go straight to Seated Leg Curls (A2)");
  await expect(ext.getByRole("button", { name: "Start rest timer for Leg Extension" })).toContainText("Rest 15–30s");
  const curl = page.locator("[aria-roledescription=slide]", { has: page.locator("h3", { hasText: /^Seated Leg Curls$/ }) });
  await expect(curl.getByRole("button", { name: "Start rest timer for Seated Leg Curls" })).toContainText("Rest 75–120s");
  const hack = page.locator("[aria-roledescription=slide]", { has: page.locator("h3", { hasText: /^Hack Squat$/ }) });
  await expect(hack.locator('[aria-label="Superset"]')).toHaveCount(0);
  await expect(hack.getByRole("button", { name: "Start rest timer for Hack Squat" })).toContainText("Rest 2–3 min");
  await ext.scrollIntoViewIfNeeded();
  await shot(page, "superset-legs");

  // Push has no opposing muscles: no pairs even with the switch on.
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await expect(page.locator('[aria-label="Superset mode"]')).toHaveCount(0);
});

test("Antagonist week: Your week switches to the diagram's Chest + Biceps + Shoulders / Legs / Back + Triceps with supersets on, and back", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await go(page, "More", "Your week");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Use the Antagonist week" }).click();
  await expect(page.getByText("You're on the Antagonist week.", { exact: false })).toBeVisible();
  const state = await page.evaluate(() => ({ week: JSON.parse(localStorage.getItem("ags:schedule") ?? "[]").map((d: { choice: string }) => d.choice), superset: localStorage.getItem("ags:superset") }));
  expect(state).toEqual({ week: ["backtri", "chestbi", "legs", "backtri", "rest", "chestbi", "legs"], superset: "on" });
  await expect(page.locator('[aria-label="Thursday session"] button[aria-pressed="true"]')).toHaveText("Rest");
  await shot(page, "antagonist-week");

  // A Chest + Biceps + Shoulders workout: three chest/curl pairs.
  await openApp(page);
  await page.locator('button[aria-label^="Chest + Bis:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await expect(page.locator('[aria-label="Superset mode"]')).toContainText("3 pairs today");
  const press = page.locator("[aria-roledescription=slide]", { has: page.locator("h3", { hasText: /^Incline Dumbbell Press$/ }) });
  await expect(press.locator('[aria-label="Superset"]')).toContainText("go straight to Spider Curl (A2)");
  const curl = page.locator("[aria-roledescription=slide]", { has: page.locator("h3", { hasText: /^Spider Curl$/ }) });
  await expect(curl.locator('[aria-label="Superset"]')).toContainText("rest 60–90s");
  await expect(curl.locator('[aria-label="Superset"]')).toContainText("Non-competing pair");
  await shot(page, "antagonist-chestbi");

  // Reset goes back to the standard week (supersets stay as the switch says).
  await openApp(page);
  await go(page, "More", "Your week");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset to my training plan" }).click();
  await expect(page.getByRole("button", { name: "Use the Antagonist week" })).toBeVisible();
});

test("recovery: add sauna and red light after a workout, time a session, undo, and the choice is remembered", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");

  await page.getByRole("button", { name: "+ Add recovery (sauna / red light)" }).click();
  await page.getByRole("button", { name: "Both" }).click();
  expect(await page.evaluate(() => localStorage.getItem("ags:recovery"))).toBe('{"sauna":true,"redlight":true}');

  // The Recovery card is last, after the lifts, with a timer for each session.
  const card = page.locator("[aria-roledescription=slide]").last();
  await expect(card.getByText("Recovery · after lifting")).toBeVisible();
  const sauna = card.locator('[aria-label="Sauna timer"]');
  const red = card.locator('[aria-label="Red light timer"]');
  await expect(sauna).toContainText("15:00");
  await expect(red).toContainText("12:00");
  await expect(sauna).toContainText("check with a doctor first");
  await expect(red).toContainText("don't look straight into the lights");
  await shot(page, "recovery-card");

  // Start, then finish early: logged with this workout.
  await sauna.getByRole("button", { name: "Start sauna" }).click();
  await expect(sauna.getByRole("button", { name: "Pause" })).toBeVisible();
  await sauna.getByRole("button", { name: "Done" }).click();
  await expect(sauna).toContainText("✓ 1 min");
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:recovery:log") ?? "{}"));
  const entries = Object.values(log) as { sauna?: { minutes: number } }[];
  expect(entries.length).toBe(1);
  expect(entries[0].sauna?.minutes).toBe(1);
  await sauna.getByRole("button", { name: "Undo" }).click();
  await expect(sauna).toContainText("15:00");

  // Drop red light from the card; the choice is remembered for the next workout.
  await card.getByRole("button", { name: "Red light · 12 min" }).click();
  await expect(red).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("ags:recovery"))).toBe('{"sauna":true,"redlight":false}');
  await openApp(page);
  await page.locator('button[aria-label^="Legs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await expect(page.locator("[aria-roledescription=slide]").last().locator('[aria-label="Sauna timer"]')).toBeAttached();

  // Remove turns it off.
  await page.locator("[aria-roledescription=slide]").last().getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "+ Add recovery (sauna / red light)" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ags:recovery"))).toBe('"off"');
});

test("weekly review: sauna and red light minutes show for the week; the line stays hidden for people who don't use them", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-11-18T12:00:00")); // a Wednesday
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await go(page, "Progress", "Weekly evolution");
  await page.locator('button[aria-label="Next week"]').click();
  await expect(page.getByText("Cardio:", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Sauna & red light:")).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem("ags:recovery", JSON.stringify({ sauna: true, redlight: true }));
    localStorage.setItem(
      "ags:recovery:log",
      JSON.stringify({
        "2026-11-16|Push": { sauna: { date: "2026-11-16", minutes: 15 }, redlight: { date: "2026-11-16", minutes: 12 } },
        "2026-11-17|Legs": { sauna: { date: "2026-11-17", minutes: 10 } },
        "2026-11-10|Pull": { sauna: { date: "2026-11-10", minutes: 15 } }, // the week before: not counted
      }),
    );
  });
  await openApp(page);
  await go(page, "Progress", "Weekly evolution");
  await page.locator('button[aria-label="Next week"]').click();
  await expect(page.getByText("Sauna & red light:", { exact: false })).toContainText(
    "Sauna 25 min (2 sessions) · Red light 12 min (1 session)",
  );
  await shot(page, "review-recovery");
});

test("weekly wins card: sauna and red light minutes can be shown on the card", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-11-18T12:00:00")); // a Wednesday
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:recovery", JSON.stringify({ sauna: true, redlight: true }));
    localStorage.setItem(
      "ags:recovery:log",
      JSON.stringify({
        "2026-11-16|Push": { sauna: { date: "2026-11-16", minutes: 15 }, redlight: { date: "2026-11-16", minutes: 12 } },
        "2026-11-17|Legs": { sauna: { date: "2026-11-17", minutes: 10 } },
        "2026-11-10|Pull": { sauna: { date: "2026-11-10", minutes: 15 } }, // an earlier week: counts toward all time
        "2026-11-25|Pull": { redlight: { date: "2026-11-25", minutes: 12 } }, // after this week: not on this week's card
      }),
    );
  });
  await openApp(page);
  await go(page, "Progress", "Weekly evolution");
  await page.locator('button[aria-label="Next week"]').click();
  await page.locator('button:has-text("Share Weekly Wins")').click();
  await page.waitForSelector('img[alt="Weekly Wins preview"]');
  const item = page.locator('label:has-text("Sauna & red light minutes: 37")');
  await expect(item).toBeVisible();
  await expect(item).toContainText("Sauna 25 · Red light 12 · All time 52 min");
  await expect(item.locator("input")).toBeChecked(); // always a default pick when logged
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('button:has-text("Save image")').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.png$/);
  await page.locator('img[alt="Weekly Wins preview"]').screenshot({ path: test.info().outputPath("wins-recovery.png") });
});

test("progress tab: sauna and red light totals this week and all time, hidden until a session is logged", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-11-18T12:00:00")); // a Wednesday; the week started Sun Nov 15
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await go(page, "Progress");
  await expect(page.locator('[aria-label="Sauna and red light"]')).toHaveCount(0);

  // Only last week's session: the banner shows, with "none yet" for this week.
  await page.evaluate(() =>
    localStorage.setItem("ags:recovery:log", JSON.stringify({ "2026-11-13|Pull": { sauna: { date: "2026-11-13", minutes: 15 } } })),
  );
  await openApp(page);
  await go(page, "Progress");
  const banner = page.locator('[aria-label="Sauna and red light"]');
  await expect(banner).toContainText("this week: none yet");
  await expect(banner).toContainText("All time: Sauna 15 min (1 session)");

  await page.evaluate(() =>
    localStorage.setItem(
      "ags:recovery:log",
      JSON.stringify({
        "2026-11-13|Pull": { sauna: { date: "2026-11-13", minutes: 15 } }, // last week: all time only
        "2026-11-16|Push": { sauna: { date: "2026-11-16", minutes: 15 }, redlight: { date: "2026-11-16", minutes: 12 } },
        "2026-11-17|Legs": { sauna: { date: "2026-11-17", minutes: 10 } },
      }),
    ),
  );
  await openApp(page);
  await go(page, "Progress");
  await expect(banner).toContainText("this week: Sauna 25 min (2 sessions) · Red light 12 min (1 session)");
  await expect(banner).toContainText("All time: Sauna 40 min (3 sessions) · Red light 12 min (1 session)");
  await banner.screenshot({ path: test.info().outputPath("progress-recovery.png") });
});

test("recovery: the sauna length can be set from 5 to 25 minutes and is remembered", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await page.getByRole("button", { name: "+ Add recovery (sauna / red light)" }).click();
  await page.getByRole("button", { name: "Sauna · 15 min" }).click();
  const sauna = page.locator("[aria-roledescription=slide]").last().locator('[aria-label="Sauna timer"]');
  await expect(sauna).toContainText("15:00");
  const more = sauna.getByRole("button", { name: "Sauna: 1 minute more" });
  for (let i = 0; i < 12; i++) if (await more.isEnabled()) await more.click();
  await expect(sauna).toContainText("25:00");
  await expect(more).toBeDisabled(); // 25 is the most
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("ags:recovery")))!)).toEqual({ sauna: true, redlight: false, saunaMinutes: 25 });
  await sauna.screenshot({ path: test.info().outputPath("sauna-length.png") });
  await sauna.getByRole("button", { name: "Sauna: 1 minute less" }).click();
  await expect(sauna).toContainText("24:00");

  // Remembered on the next workout; the buttons hide once the timer starts.
  await openApp(page);
  await page.locator('button[aria-label^="Legs:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  const next = page.locator("[aria-roledescription=slide]").last().locator('[aria-label="Sauna timer"]');
  await expect(next).toContainText("24:00");
  await next.getByRole("button", { name: "Start sauna" }).click();
  await expect(next.locator('[aria-label="Sauna length"]')).toHaveCount(0);
});

test("recovery: the red light length can be set from 5 to 20 minutes, separately from the sauna", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  await page.getByRole("button", { name: "+ Add recovery (sauna / red light)" }).click();
  await page.getByRole("button", { name: "Both" }).click();
  const card = page.locator("[aria-roledescription=slide]").last();
  const red = card.locator('[aria-label="Red light timer"]');
  await expect(red).toContainText("12:00");
  const more = red.getByRole("button", { name: "Red light: 1 minute more" });
  for (let i = 0; i < 10; i++) if (await more.isEnabled()) await more.click();
  await expect(red).toContainText("20:00");
  await expect(more).toBeDisabled(); // 20 is the most
  await expect(red).toContainText("5–20 min");
  await expect(card.locator('[aria-label="Sauna timer"]')).toContainText("15:00"); // the sauna is unchanged
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("ags:recovery")))!)).toEqual({ sauna: true, redlight: true, redlightMinutes: 20 });
  await red.screenshot({ path: test.info().outputPath("redlight-length.png") });
});

test("macros & recipes: budget from body weight, recipes to match, and Use as my targets is logged and undoable", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  await page.locator('button:has-text("Macro calculator & recipes")').click();
  await expect(page.locator("h1")).toContainText("Macros & recipes");
  expect(await page.evaluate(() => localStorage.getItem("ags:macros:calc"))).toBeNull(); // nothing saved by opening

  await page.getByLabel("Body weight in lb").fill("180");
  const split = page.locator('[aria-label="Macro split"]');
  await expect(page.locator('[aria-label="Daily calories"]')).toContainText("1,980");
  await expect(split).toContainText("198 g");
  await expect(split).toContainText("173 g");
  await expect(split).toContainText("55 g");

  await page.locator('[aria-label="Calorie budget"] >> text=Aggressive').click();
  await page.getByLabel("Body weight in lb").fill("165");
  await expect(split).toContainText("165 g");
  await expect(split).toContainText("144 g");
  await expect(split).toContainText("46 g");
  await expect(page.getByRole("heading", { name: "Recipes for 1,650 kcal" })).toBeVisible();
  await expect(page.locator('[aria-label="Recipes"]')).toContainText("Written for 1,650 kcal");
  await expect(page.locator('[aria-label="Breakfast"]')).toContainText("7 egg whites");
  await expect(page.locator('[aria-label="Lunch"]')).toContainText("Carb-heavy");
  const lunch = page.locator('[aria-label="Lunch"]');
  await expect(lunch).toContainText("50 g basmati rice, cooked, with the tomato paste");
  await expect(lunch).toContainText("10 g tomato paste, cooked into the rice");
  await expect(lunch).toContainText("30 g avocado, sliced");
  await expect(lunch).toContainText("together in the Instant Pot");
  await expect(lunch).not.toContainText("potato");
  await lunch.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("tomato-rice-lunch.png") });
  await expect(page.locator('[aria-label="Weekly rotation"]')).toContainText("Salmon + lentils");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:macros:calc")!))).toEqual({ weightLb: 165, mode: "aggressive" });
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:targets"))).toBeNull(); // not until tapped
  await shot(page, "macros");

  await page.getByLabel("Body weight in lb").fill("190");
  await expect(page.locator('[aria-label="Recipes"]')).toContainText("Scaled from the 1,815 kcal plan");

  await page.getByLabel("Body weight in lb").fill("165");
  // After changing weight and mode there is one "Use these recipes" card, with this budget's targets.
  await expect(page.locator('[aria-label="Use as meal plan"]')).toHaveCount(1);
  await expect(page.locator('[aria-label="Use as meal plan"]')).toContainText("165 P · 144 C · 46 F g");
  await expect(page.locator('[aria-label="Shopping for the week"]')).toHaveCount(1);
  await page.locator('button:has-text("Use as my Current targets")').click();
  await expect(page.locator("[role=status]")).toContainText("Saved as your Current targets");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:meals:targets")!).current)).toEqual({ protein: 165, carbs: 144, fat: 46 });

  await page.locator('button:has-text("Open Meal plan")').click();
  const last = page.locator('[aria-label="Last target change"]');
  await expect(last).toContainText("set by you from the macro calculator");
  await last.locator('button:has-text("Undo")').click();
  await expect(page.locator("[role=status]")).toContainText("previous targets are back");
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:targets"))).toBeNull();
});

test("macros & recipes is in More, and opens with the latest body-tracker weight", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:body:entries", JSON.stringify([{ id: "a", date: "2026-11-01", weightLb: 172, source: "manual" }]));
  });
  await openApp(page);
  await go(page, "More", "Macros & recipes");
  await expect(page.getByLabel("Body weight in lb")).toHaveValue("172");
  await expect(page.locator('[aria-label="Daily calories"]')).toContainText("1,892"); // 172 × 11
});

test("macros & recipes: a week's shopping goes to the grocery list, less food on hand, never twice", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:macros:calc", JSON.stringify({ weightLb: 165, mode: "aggressive" }));
    localStorage.setItem("ags:nutrition:inventory", JSON.stringify([{ id: "s", name: "Sardines", qty: 10, unit: "can", note: "", source: "manual", addedAt: Date.now() }]));
  });
  await openApp(page);
  await go(page, "More", "Macros & recipes");
  const shop = page.locator('[aria-label="Shopping for the week"]');
  expect(await page.evaluate(() => localStorage.getItem("ags:nutrition:grocery"))).toBeNull(); // nothing until tapped
  await shop.locator("summary").click();
  await expect(shop).toContainText("Wild salmon");
  await shop.locator('button:has-text("Add the week to my grocery list")').click();
  await expect(shop.locator("[role=status]")).toContainText("Already on hand: Sardines");
  const list = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:nutrition:grocery")!));
  expect(list.find((i: { name: string }) => i.name === "Wild salmon")).toMatchObject({ qty: 930, unit: "g", from: "meal" });
  expect(list.find((i: { name: string }) => i.name === "Sardines")).toBeUndefined();
  // Tomato rice and avocado for the week; tomato paste and roma tomatoes are separate lines.
  expect(list.find((i: { name: string }) => i.name === "Basmati rice")).toMatchObject({ qty: 350, unit: "g" });
  expect(list.find((i: { name: string }) => i.name === "Tomato paste")).toMatchObject({ qty: 70, unit: "g" });
  expect(list.find((i: { name: string }) => i.name === "Roma tomatoes")).toBeTruthy();
  expect(list.find((i: { name: string }) => i.name === "Avocados")).toMatchObject({ qty: 210, unit: "g" });
  expect(list.find((i: { name: string }) => /potato/i.test(i.name))).toBeUndefined();
  // A second tap updates the same lines instead of adding another week or duplicates.
  await shop.locator('button:has-text("Update the week on my grocery list")').click();
  await expect(shop.locator("[role=status]")).toContainText("not added twice");
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem("ags:nutrition:grocery")!));
  expect(again.map((i: { id: string }) => i.id)).toEqual(list.map((i: { id: string }) => i.id));
  expect(again.find((i: { name: string }) => i.name === "Wild salmon").qty).toBe(930);
  await shop.locator('button:has-text("Open grocery list")').click();
  await expect(page.locator("text=Wild salmon").first()).toBeVisible();
  await expect(page.locator("text=Tomato paste").first()).toBeVisible();
  await page.locator("text=Basmati rice").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("tomato-rice-grocery.png") });
  await page.locator("button:has-text('Back')").first().click();
  await expect(page.locator("h1")).toContainText("Macros & recipes");
});

test("macros & recipes: use the recipes as a phase's meal plan: its meals and targets change, eaten ticks and the other phase stay", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:macros:calc", JSON.stringify({ weightLb: 165, mode: "conservative" }));
    localStorage.setItem("ags:meals:phase", "phase2");
    localStorage.setItem("ags:meals", JSON.stringify({ [new Date().toLocaleDateString("en-CA")]: { breakfast: true } }));
  });
  await openApp(page);
  await go(page, "More", "Macros & recipes");
  const use = page.locator('[aria-label="Use as meal plan"]');
  await use.locator('button:has-text("Use these recipes as my Phase 2 meal plan")').click();
  await expect(use.locator("[role=status]")).toContainText("182 P · 159 C · 50 F");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:meals:targets")!).phase2)).toEqual({ protein: 182, carbs: 159, fat: 50 });

  await use.locator('button:has-text("Open Meal plan")').click();
  await expect(page.locator('[aria-label="Post-workout breakfast"]')).toContainText("Egg White Scramble with Mushroom");
  await expect(page.locator('[aria-label="Post-workout breakfast"]')).toContainText("6 egg whites");
  await expect(page.locator('[aria-label="Post-workout breakfast"]')).toContainText("✓ Eaten"); // today's tick kept
  await expect(page.locator('[aria-label="Dinner"]')).toContainText("Chicken & Lentil Stew");
  await expect(page.locator('[aria-label="Last target change"]')).toContainText("set by you from the macro calculator");
  // The other phase keeps its meals.
  await page.locator('[aria-label="Nutrition phase"] button').first().click();
  await expect(page.locator('[aria-label="Post-workout breakfast"]')).toContainText("Egg Omelet & Sardines");
  await shot(page, "macros-meal-plan");

  await page.locator("button:has-text('Back')").last().click();
  await expect(page.locator("h1")).toContainText("Macros & recipes");
});

test("macros & recipes: undo right after using the recipes as the meal plan", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:macros:calc", JSON.stringify({ weightLb: 165, mode: "aggressive" }));
  });
  await openApp(page);
  await go(page, "More", "Macros & recipes");
  const use = page.locator('[aria-label="Use as meal plan"]');
  await use.locator('button:has-text("Use these recipes as my Current meal plan")').click();
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("ags:meals:custom")!)).sort())).toEqual(["breakfast:current", "dinner:current", "lunch:current"]);
  await use.locator('button:has-text("Undo")').click();
  await expect(use.locator("[role=status]")).toContainText("previous Current meals and targets are back");
  expect(await page.evaluate(() => [localStorage.getItem("ags:meals:custom"), localStorage.getItem("ags:meals:targets")])).toEqual([null, null]);
});
