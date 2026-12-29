import { expect, test } from "@playwright/test";
import { RPC, person, wallet } from "./fork";
test.skip(!RPC, "needs a local fork");
test.setTimeout(270_000);

test("claim, shield and deposit encrypted collateral through the UI", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await wallet(page, person());
  const main = page.locator("main");
  await page.goto("/faucet");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Browser wallet" }).click();
  await main.getByRole("button", { name: "Claim test tokens" }).click();
  await expect(main.getByText("Claimed. These are")).toBeVisible({ timeout: 80_000 });
  await main.getByRole("link", { name: "Encrypt or decrypt tokens" }).click();
  await main.getByLabel("tBNBx to ctBNB", { exact: true }).fill("3");
  await main.locator("form").getByRole("button", { name: "Encrypt to ctBNB" }).click();
  await expect(main.getByText("ctBNB received", { exact: false }).first()).toBeVisible({ timeout: 80_000 });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Borrow" }).click();
  await main.getByLabel("Amount").first().fill("2");
  await main.locator("form").first().getByRole("button", { name: "Add collateral" }).click();
  // The fork accepts the real relayer's encryption proof. Decrypting is impossible there, so the app must say so plainly.
  await expect(main.getByText(/^Confirmed/).first()).toBeVisible({ timeout: 110_000 });
  await page.screenshot({ path: "test-results/shots/fork-borrow.png", fullPage: true });
  for (const r of ["Overview", "Capital Passport", "Activity", "Settings", "Strategies"]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: r }).click();
    await expect(page.locator("h1")).toHaveText(r);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `test-results/shots/fork-${r.replace(" ", "-")}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});
