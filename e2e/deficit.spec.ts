// Macros & recipes: the deficit from the template (synthetic data), steps 3 and 4.
import { test, expect, openApp } from "./support/test";

test("deficit: DAC − (eaten − burn), lb a week against the 1–3 band, and an adjustable planned deficit", async ({ page, context }) => {
  await context.clock.setFixedTime(new Date("2026-12-17T12:00:00"));
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    // A synthetic Cronometer import for today: 1,668 kcal eaten.
    localStorage.setItem(
      "ags:cronometer",
      JSON.stringify([{ date: "2026-12-17", kcal: 1668, protein: 170, netCarbs: 140, carbs: 160, fat: 48, fiber: 20 }]),
    );
  });
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  await page.locator('button:has-text("Macro calculator & recipes")').click();
  await page.locator('[aria-label="Calorie budget"] >> text=Aggressive').click();
  await page.getByLabel("Body weight in lb").fill("180");

  const card = page.locator('section[aria-label="Deficit"]');
  await expect(card.getByLabel("Eaten (kcal)")).toHaveValue("1668");
  await expect(card).toContainText("From today's log: 1,668");
  await expect(card.getByLabel("Burn (kcal)")).toHaveValue("500");
  const math = card.locator('[aria-label="Deficit math"]');
  await expect(math).toContainText("1,800");
  await expect(math).toContainText("1,168");
  await expect(card.locator('[aria-label="Deficit kcal"]')).toHaveText("632 kcal");
  await expect(card.locator('[aria-label="Weekly loss"]')).toContainText("1.26 lb a week");
  await expect(card.getByRole("status")).toContainText("Within your 1–3 lb a week band");
  expect(await page.evaluate(() => localStorage.getItem("ags:macros:deficit"))).toBeNull(); // nothing saved by opening
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: test.info().outputPath("deficit-example.png") });

  // Ate more, burned less: under 1 lb a week, and the rule says so.
  await card.getByLabel("Eaten (kcal)").fill("1800");
  await card.getByLabel("Burn (kcal)").fill("200");
  await expect(card.locator('[aria-label="Deficit kcal"]')).toHaveText("200 kcal");
  await expect(card.getByRole("status")).toContainText("cut 100 kcal of food or add 100 kcal of burn");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:macros:deficit")!))).toEqual({ burn: 200, planned: 500 });

  // Planned deficit: 500 → 700 with a 200 burn means eating 1,300.
  await expect(card.locator('[aria-label="Planned deficit"]')).toHaveText("500 kcal");
  await card.getByRole("button", { name: "Bigger deficit" }).click();
  await card.getByRole("button", { name: "Bigger deficit" }).click();
  await expect(card.locator('[aria-label="Planned deficit"]')).toHaveText("700 kcal");
  await expect(card.locator('[aria-label="Planned result"]')).toHaveText("Eat 1,300 kcal with a 200 kcal burn → 1.40 lb a week.");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ags:macros:deficit")!))).toEqual({ burn: 200, planned: 700 });

  // Remembered on return; the calorie budget and targets are untouched.
  await page.reload();
  await openApp(page);
  await page.locator("nav[aria-label=Main] >> text=Meals").dispatchEvent("click");
  await page.locator('button:has-text("Macro calculator & recipes")').click();
  await expect(page.locator('[aria-label="Daily calories"]')).toContainText("1,800");
  await expect(card.getByLabel("Burn (kcal)")).toHaveValue("200");
  await expect(card.locator('[aria-label="Planned deficit"]')).toHaveText("700 kcal");
  expect(await page.evaluate(() => localStorage.getItem("ags:meals:targets"))).toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("deficit-phone.png") });
});
