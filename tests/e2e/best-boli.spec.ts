import { expect, test } from "@playwright/test";

test("homepage loads with responsive navigation and leaderboard", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Money makes the claim/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Leaderboard" })).toBeVisible();
  await expect(page.getByTestId("leaderboard-row").first()).toBeVisible();
  if (isMobile) await expect(page.getByText("Menu", { exact: true })).toBeVisible();
  else await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
});

test("new listing test checkout confirms settlement", async ({ page }, testInfo) => {
  await page.goto("/");
  const handle = `@E2EBoli${testInfo.project.name}`;
  const input = page.getByLabel("Website or X handle");
  await input.fill(handle);
  await input.blur();
  await page.getByLabel("Bid target in whole INR").fill("5000");
  await page.getByRole("button", { name: /Place bid|Boost/ }).click();
  const confirmation = page.getByRole("status");
  await expect(confirmation).toContainText("Confirmed.", { timeout: 15_000 });
  await expect(confirmation.getByRole("link", { name: "View listing" })).toHaveAttribute("href", /^\/product\//);
});

test("existing listing changes the bid desk to boost mode", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Website or X handle");
  await input.fill("northstar-ai.example");
  await input.blur();
  const boostDesk = page.getByRole("region", { name: "Boost your listing" });
  await expect(boostDesk).toBeVisible();
  await expect(boostDesk).toContainText("Current");
  await expect(boostDesk).toContainText("Add");
});

test("category filter and product detail pages are crawlable", async ({ page }) => {
  await page.goto("/category/developer-tools");
  await expect(page.getByRole("heading", { name: "Developer Tools" })).toBeVisible();
  await page.goto("/product/northstar-ai");
  await expect(page.getByRole("heading", { name: "Northstar AI" })).toBeVisible();
  await expect(page.getByText("Verified total", { exact: true })).toBeVisible();
});
