import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:8001";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  // The tests build the app and run it in a container of its own, with an empty
  // database that is thrown away, so they never touch your boards.
  webServer: {
    command: [
      "docker build -t pm-app-e2e .",
      "docker rm -f pm-app-e2e",
      "docker run --rm --name pm-app-e2e -p 127.0.0.1:8001:8000 pm-app-e2e",
    ].join(" && "),
    url: `${baseURL}/health`,
    cwd: "..",
    timeout: 600_000,
  },
  globalSetup: "./tests/setup.ts",
  globalTeardown: "./tests/teardown.ts",
  projects: [
    {
      name: "chromium",
      // Set PLAYWRIGHT_CHANNEL=chrome to use the installed Chrome.
      use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL },
    },
  ],
});
