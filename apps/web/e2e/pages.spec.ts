import { expect, test } from "@playwright/test";
const ROUTES = ["/", "/overview", "/faucet", "/shield", "/payments", "/swap", "/lend", "/borrow", "/vaults", "/passport", "/strategies", "/activity", "/settings", "/docs"];
for (const [name, width, height] of [["mobile", 375, 812], ["tablet", 768, 1024], ["desktop", 1440, 900]] as const)
  test(`every page renders without errors or sideways scroll on ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    await page.setViewportSize({ width, height });
    for (const r of ROUTES) {
      expect((await page.goto(r))?.status(), r).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${r} overflow`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/shots/${name}${r === "/" ? "-landing" : r.replace("/", "-")}.png`, fullPage: true });
    }
    expect(errors).toEqual([]);
  });
test("the phone menu opens and navigates", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/overview");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Capital Passport" }).click();
  await expect(page).toHaveURL(/passport/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Capital Passport");
});
