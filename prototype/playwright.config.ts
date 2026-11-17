import { defineConfig, devices } from "@playwright/test";

const PORT = 3201;

// End-to-end tests run against a production build, the same way the pages are
// served after `next build`. `npm test` only runs the node unit tests.
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    // proxy.ts refuses requests in a production server unless this is set (#46).
    env: { PROTOTYPE_ALLOW_PRODUCTION: "1" },
    url: `http://localhost:${PORT}/academics`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
