// The Home week strip (synthetic data): tap a day to see what it holds; tap again to close.
import { test, expect, openApp } from "./support/test";

test("tap a day in the week to see its plan: later days, today and past days", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-12-17T12:00:00")); // a Thursday
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("ags:missed:since", JSON.stringify("2026-12-13"));
    localStorage.setItem(
      "ags:schedule:days",
      JSON.stringify({
        "2026-12-13": { choice: "rest", name: "Rest", cardio: "Cardio Day" },
        "2026-12-14": { choice: "push", name: "Chest", cardio: "StairMaster 40 min" },
      }),
    );
  });
  await openApp(page);
  const week = page.locator('section[aria-label="This week"]');
  const day = (date: string) => week.locator(`button[aria-label^="${date}"]`);
  const panel = week.locator('[role="region"][aria-label^="Plan for"]');
  await expect(panel).toHaveCount(0);

  // Friday (default week): the pump day, its exercises listed, and the cardio plan.
  await day("2026-12-18").click();
  await expect(panel).toContainText("Coming up");
  await expect(panel).toContainText("Chest + Rear Delt Pump w/ Biceps");
  await expect(panel).toContainText("StairMaster 40 min");
  await expect(panel.locator("details[open] li").first()).toBeVisible();
  await expect(panel).toContainText(/\d+ exercises/);
  await expect(day("2026-12-18")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: test.info().outputPath("day-preview-friday.png"), fullPage: true });

  // Saturday: rest, Cardio Day.
  await day("2026-12-19").click();
  await expect(panel).toContainText("Rest day from lifting.");
  await expect(panel).toContainText("Cardio Day");
  await expect(panel).not.toContainText("Chest + Rear Delt");

  // Monday (past): what was planned then and how it went; no exercise list.
  await day("2026-12-14").click();
  await expect(panel).toContainText("Planned that day");
  await expect(panel).toContainText("Chest");
  await expect(panel).toContainText("Missed");
  await expect(panel.locator("details")).toHaveCount(0);

  // Today: the Today card's session, exercises collapsed.
  await day("2026-12-17").click();
  await expect(panel).toContainText("Shoulders & Triceps");
  await expect(panel.locator("details:not([open])")).toHaveCount(1);

  // Tapping the open day again closes it; nothing was started or logged.
  await day("2026-12-17").click();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("ags:active-workout"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("ags:history"))).toBeNull();
});
