import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "mobile", use: { ...devices["Pixel 5"], channel: "chrome" } },
  ],
  webServer: {
    command: [
      "PAYMENT_PROVIDER=test",
      "RAZORPAY_MODE=test",
      "NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_best_boli",
      "RAZORPAY_KEY_ID=rzp_test_best_boli",
      "RAZORPAY_KEY_SECRET=e2e-razorpay-secret",
      "RAZORPAY_WEBHOOK_SECRET=e2e-webhook-secret",
      "DEMO_MODE=true",
      "REQUIRE_LISTING_APPROVAL=false",
      "ADMIN_BASIC_USERNAME=e2e-admin",
      "ADMIN_BASIC_PASSWORD=e2e-password",
      "pnpm dev",
    ].join(" "),
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
