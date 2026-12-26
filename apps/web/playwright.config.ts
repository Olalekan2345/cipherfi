import { defineConfig } from "@playwright/test";
// Pages always run. The wallet flow needs a local fork: E2E_FORK=http://127.0.0.1:8597 (docs/deployment/BNB_TESTNET.md).
// E2E_BASE_URL=https://… tests a hosted copy instead of a local server.
const site = process.env.E2E_BASE_URL;
export default defineConfig({
  testDir: "e2e", timeout: 170_000, workers: 3, fullyParallel: true, reporter: "list",
  use: { baseURL: site ?? "http://127.0.0.1:3197", screenshot: "only-on-failure" },
  webServer: site ? undefined : { command: "node node_modules/next/dist/bin/next start -p 3197 -H 127.0.0.1", url: "http://127.0.0.1:3197", reuseExistingServer: true, timeout: 60_000 },
});
