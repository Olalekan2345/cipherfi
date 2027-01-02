import { expect, test } from "@playwright/test";
const ROUTES = ["/", "/overview", "/faucet", "/shield", "/payments", "/swap", "/lend", "/borrow", "/vaults", "/passport", "/strategies", "/loans", "/sales", "/team", "/payroll", "/launch", "/duel", "/access", "/activity", "/settings", "/docs"];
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
test("a refresh keeps the wallet connected, even beside a wallet that never answers or when it loads late", async ({ page }) => {
  await page.addInitScript(() => {
    const again = sessionStorage.getItem("seen") !== null, me = "0x8101195BDC94c274b658F4c38B29CF42720e3676";
    sessionStorage.setItem("seen", "1");
    const wallet = (n: number, name: string, request: (x: { method: string }) => Promise<unknown>) => () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({
      info: { uuid: `${n}1111111-1111-4111-8111-111111111111`, name, rdns: `test.wallet${n}`, icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" }, provider: providers[n] ??= { request, on() {}, removeListener() {} },
    }) }));
    const providers: Record<number, unknown> = {};
    const silent = wallet(1, "Silent wallet", ({ method }) => (again ? new Promise(() => {}) : Promise.resolve(/ccounts/.test(method) ? [] : "0x1")));
    const mine = wallet(2, "My wallet", async ({ method }) => (/ccounts/.test(method) ? [me] : method === "eth_chainId" ? "0x61" : method === "wallet_requestPermissions" ? [{ parentCapability: "eth_accounts" }] : null));
    let ready = !again;
    const announce = () => { silent(); if (ready) mine(); };
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
    if (again) setTimeout(() => { ready = true; mine(); }, 1_500);
  });
  await page.goto("/lend");
  const bar = page.getByRole("banner"), pill = bar.locator("summary");
  await bar.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /My wallet/ }).click();
  await expect(pill).toContainText("0x8101…3676");
  await page.reload();
  await expect(pill).toContainText("0x8101…3676", { timeout: 15_000 });
  // Leaving on purpose has to last through a refresh too.
  await pill.click();
  await bar.getByRole("button", { name: "Disconnect" }).click();
  await page.reload();
  await page.waitForTimeout(3_000);
  await expect(bar.getByRole("button", { name: "Connect wallet" })).toBeEnabled();
});
test("the privacy check warns about a matching amount, and the hiding times are remembered", async ({ page }) => {
  await page.addInitScript(() => {
    const me = "0x8101195BDC94c274b658F4c38B29CF42720e3676";
    localStorage.setItem(`cipherfi.moves.${me.toLowerCase()}`, JSON.stringify([{ key: "USDC", way: "in", amount: "731250000", at: Math.floor(Date.now() / 1000) - 3 * 86_400 }]));
    const request = async ({ method }: { method: string }) => (/ccounts/.test(method) ? [me] : method === "eth_chainId" ? "0x61" : method === "wallet_requestPermissions" ? [{ parentCapability: "eth_accounts" }] : null);
    (window as unknown as { ethereum: unknown }).ethereum = { request, on() {}, removeListener() {} };
  });
  await page.goto("/shield");
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Browser wallet/ }).click();
  const main = page.locator("main"), check = main.getByRole("region", { name: "Privacy check" });
  await main.getByRole("button", { name: "Decrypt", exact: true }).click();
  await expect(check).toHaveCount(0);
  await main.getByLabel("Amount").fill("731.25");
  await expect(check).toContainText("You encrypted exactly 731.25 cUSDC 3d 0h ago.");
  await page.screenshot({ path: "test-results/shots/privacy-check.png", fullPage: true });
  await check.getByRole("button", { name: "Use 700 cUSDC instead" }).click();
  await expect(main.getByLabel("Amount")).toHaveValue("700");
  await expect(check).toContainText("doesn't match your earlier conversions");
  // Advice only: the button to go ahead stays usable.
  await expect(main.getByRole("button", { name: "Decrypt to USDCMock" })).toBeEnabled();
  await page.goto("/settings");
  await expect(main.getByLabel("When you do nothing for")).toHaveValue("5", { timeout: 15_000 });
  await main.getByLabel("When you do nothing for").selectOption({ label: "15 minutes" });
  await page.reload();
  await expect(main.getByLabel("When you do nothing for")).toHaveValue("15", { timeout: 15_000 });
  await expect(main.getByLabel("After leaving the tab for")).toHaveValue("1");
});
