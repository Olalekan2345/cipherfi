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
test("the landing page explains itself as you scroll, and its two tools work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Move money with hidden numbers on BNB Chain." })).toBeVisible();
  const story = page.getByRole("region", { name: "How it works" });
  for (const [step, at] of [[1, 0.1], [2, 0.35], [3, 0.6], [4, 0.9]] as const) {
    await story.evaluate((el, f) => scrollTo(0, el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) * f), at);
    await expect(story).toHaveAttribute("data-step", String(step));
  }
  const example = page.getByRole("region", { name: /^Try it/ }), slider = example.getByRole("slider");
  await expect(example.getByText("Yes, qualifies")).toBeVisible();
  await slider.fill("300");
  await expect(example.getByText("No, does not qualify")).toBeVisible();
  const box = page.getByLabel("Their wallet address");
  await box.fill("0x123");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("That isn't a wallet address")).toBeVisible();
  await box.fill("0x8101195BDC94c274b658F4c38B29CF42720e3676");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page).toHaveURL(/\/passport\?ask=0x8101195BDC94c274b658F4c38B29CF42720e3676/);
});
test("reduced motion shows everything at rest", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto("/");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  const word = page.locator("section[aria-hidden] p", { hasText: "Passport" });
  await word.scrollIntoViewIfNeeded();
  expect(await word.evaluate((el) => el.getBoundingClientRect().width <= innerWidth)).toBe(true);
});
test("the wallet chooser connects a browser wallet and leaves Privy alone until a phone is picked", async ({ page, context }) => {
  const privy: string[] = [];
  await page.route(/privy\.(io|systems)|walletconnect\.(com|org)/, (r) => { privy.push(r.request().url()); return r.abort(); });
  await page.addInitScript(() => {
    const request = async ({ method }: { method: string }) => (/ccounts/.test(method) ? ["0x8101195BDC94c274b658F4c38B29CF42720e3676"] : method === "eth_chainId" ? "0x61" : method === "wallet_requestPermissions" ? [{ parentCapability: "eth_accounts" }] : null);
    (window as unknown as { ethereum: unknown }).ethereum = { request, on() {}, removeListener() {} };
  });
  await page.goto("/shield");
  const open = page.getByRole("banner").getByRole("button", { name: "Connect wallet" }), chooser = page.getByRole("dialog", { name: "Connect a wallet" });
  await open.click();
  await expect(chooser.getByRole("button", { name: /Phone wallet/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chooser).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await chooser.getByRole("button", { name: /Browser wallet/ }).click();
  await expect(page.getByRole("banner").getByText("0x8101…3676").first()).toBeVisible();
  expect(privy).toEqual([]);
  const pill = page.getByRole("banner").locator("summary"), copy = page.getByRole("banner").getByRole("button", { name: "Copy address" });
  await pill.click();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await copy.click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Address copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("0x8101195BDC94c274b658F4c38B29CF42720e3676");
  await expect(copy).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(copy).toBeHidden();
  await expect(pill).toBeFocused();
  await pill.click();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(copy).toBeHidden();
  await pill.click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await open.click();
  await chooser.getByRole("button", { name: /Phone wallet/ }).click();
  // About 1.7 MB of code loads first, which takes a while on a slow connection.
  await expect.poll(() => privy.length, { timeout: 30_000 }).toBeGreaterThan(0);
});
