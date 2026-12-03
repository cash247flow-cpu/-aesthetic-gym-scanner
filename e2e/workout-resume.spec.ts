// Leaving a workout and coming back (synthetic data): a late session that runs past midnight
// is resumed, not restarted, and targets the app prefilled but you never did don't count.
import { test, expect, openApp } from "./support/test";

const shot = async (page: import("@playwright/test").Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

/** Opens Push and returns the first exercise's slide and name. */
async function openPush(page: import("@playwright/test").Page) {
  await openApp(page);
  await page.locator('button[aria-label^="Push:"]').dispatchEvent("click");
  await page.waitForSelector("text=Back to home");
  const slide = page.locator("[aria-roledescription=slide]").first();
  return { slide, name: await slide.locator("h2, h3").first().innerText() };
}

/** Seeds the first Push exercise's log, then reopens Push fresh. */
async function seedFirstExercise(page: import("@playwright/test").Page, rec: object) {
  const { name } = await openPush(page);
  await page.evaluate(
    ([n, r]) => {
      localStorage.setItem(`ags:log:${n}`, JSON.stringify(r));
      localStorage.removeItem("ags:active-workout");
    },
    [name, rec] as const,
  );
  return openPush(page);
}

test("a workout left for Home just before midnight resumes after it, without restarting", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-02T23:50:00") });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  const lastWeek = [1, 2, 3].map(() => ({ weight: "100", reps: "10", done: true }));
  const { slide } = await seedFirstExercise(page, { date: "2026-11-25", sets: lastWeek, prevSets: [], unit: "lb" });
  // Targets from last week: same weight, +1 rep.
  await expect(slide.getByLabel("Set 1 reps")).toHaveValue("11");
  await slide.getByLabel("Set 1 reps").fill("12");
  await slide.locator('button[aria-label="Mark set 1 done"]').click();

  // Rest, look at the day's meals on Home, and come back after midnight.
  await page.locator('button:has-text("Back to home")').click();
  await page.clock.fastForward("15:00"); // 00:05 on Dec 3
  await openApp(page);
  const resume = page.locator("text=Tap to resume where you left off");
  await expect(resume).toBeVisible();
  await shot(page, "resume-after-midnight");
  await resume.click();
  await page.waitForSelector("text=Back to home");

  const back = page.locator("[aria-roledescription=slide]").first();
  // The set done before midnight is still there and ticked; the rest keep last week's targets.
  await expect(back.getByLabel("Set 1 reps")).toHaveValue("12");
  await expect(back.getByRole("button", { name: "Set 1 done — tap to undo" })).toBeVisible();
  await expect(back.getByLabel("Set 2 weight in lb")).toHaveValue("100");
  await expect(back.getByLabel("Set 2 reps")).toHaveValue("11");
  // "Previous" is still last week, not tonight's half-done session.
  await expect(back.locator('button[aria-label="Use previous: 100 lb for 10 reps"]')).toHaveCount(3);
  await shot(page, "resumed-workout");

  // Everything stays on the day the workout started.
  const dates = await page.evaluate(() => ({
    active: JSON.parse(localStorage.getItem("ags:active-workout")!).date,
    logs: Object.keys(localStorage)
      .filter((k) => k.startsWith("ags:log:"))
      .map((k) => JSON.parse(localStorage.getItem(k)!).date),
  }));
  expect(dates.active).toBe("2026-12-02");
  expect(new Set(dates.logs)).toEqual(new Set(["2026-12-02"]));
});

test("a workout left idle for hours after midnight is over; the next one starts fresh", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-02T23:50:00") });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  const { slide } = await openPush(page);
  await slide.getByLabel("Set 1 weight in lb").fill("100");
  await slide.getByLabel("Set 1 reps").fill("10");
  await slide.locator('button[aria-label="Mark set 1 done"]').click();
  await page.locator('button:has-text("Back to home")').click();
  await page.clock.fastForward("08:00:00"); // 07:50 the next morning
  await openApp(page);
  await expect(page.locator("text=Tap to resume where you left off")).toHaveCount(0);
});

test("only sets that were ticked count as last time; unticked targets don't drive progression", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  // Last session: one set done; two prefilled targets never ticked.
  const { slide } = await seedFirstExercise(page, {
    date: "2020-01-01",
    sets: [
      { weight: "100", reps: "12", done: true },
      { weight: "100", reps: "11", done: false },
      { weight: "100", reps: "11", done: false },
    ],
    prevSets: [],
    unit: "lb",
  });
  await expect(slide.locator('button[aria-label^="Use previous:"]')).toHaveCount(1);
  await expect(slide.locator('button[aria-label="Use previous: 100 lb for 12 reps"]')).toHaveCount(1);
});
