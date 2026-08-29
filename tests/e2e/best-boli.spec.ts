import { expect, test } from "@playwright/test";

test("homepage loads with responsive navigation and the open sponsored leaderboard", async ({ page, isMobile }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
  await page.goto("/");
  const leaderboardHeading = page.getByRole("heading", { name: "See who owns the top spot." });
  const firstLeaderboardRow = page.getByTestId("leaderboard-row").first();
  await expect(leaderboardHeading).toBeVisible();
  await expect(firstLeaderboardRow).toBeVisible();
  const [leaderboardBox, rowBox, viewport] = await Promise.all([
    leaderboardHeading.boundingBox(),
    firstLeaderboardRow.boundingBox(),
    page.evaluate(() => ({ height: window.innerHeight })),
  ]);
  expect(leaderboardBox?.y).toBeLessThan(rowBox?.y || Number.POSITIVE_INFINITY);
  expect(rowBox?.y).toBeLessThan(viewport.height);
  await expect(page.getByRole("heading", { name: /Bid for attention/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What's moving right now." })).toBeVisible();
  await expect(page.getByText("Sponsored ranking", { exact: true }).first()).toBeVisible();
  if (isMobile) await expect(page.getByText("Menu", { exact: true })).toBeVisible();
  else await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.locator(".footer-brand__visitors")).toHaveText(/^\d[\d,]* people visited this website since its launch\.$/);
  await expect(page.getByRole("link", { name: "rs9729336@gmail.com" })).toHaveAttribute("href", "mailto:rs9729336@gmail.com");
  expect(browserErrors).toEqual([]);
});

test("existing listing boost charges only the delta and warns that rank can move", async ({ page }) => {
  await page.goto("/submit?listing=northstar-ai&target=5000");
  await expect(page.getByRole("heading", { name: "Move Northstar AI higher." })).toBeVisible();
  await expect(page.getByText("₹2,480", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Custom cumulative target in INR")).toHaveValue("5000");
  await expect(page.getByText("₹2,520", { exact: true })).toBeVisible();
  await expect(page.locator(".boost-listing-form__warning")).toContainText(/board can move before payment completes/i);
});

test("simulated checkout captures once and confirms the sponsored placement", async ({ page }, testInfo) => {
  const suffix = testInfo.project.name.replace(/\W/g, "").toLowerCase();
  await page.goto("/submit");
  await page.getByRole("radio", { name: /^Website/ }).check();
  await page.getByRole("button", { name: "Build My Listing" }).click();
  await page.getByLabel("Website name").fill(`Pay Flow ${suffix}`);
  await page.getByLabel("Category", { exact: true }).selectOption("developer-tools");
  await page.getByLabel("Short description").fill("A fictional listing used to verify the complete simulated payment journey.");
  await page.getByLabel("Destination URL").fill(`https://example.com/pay-flow-${suffix}`);
  await page.getByLabel("Email").fill(`payflow-${suffix}@example.com`);
  await page.getByRole("button", { name: "Choose My Position" }).click();
  await page.getByRole("button", { name: /Enter the Board/ }).click();

  await expect(page.getByText("Your payment is confirmed.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Payment confirmed" })).toBeDisabled();
  await expect(page.getByRole("region", { name: "Confirmed payment and placement" })).toBeVisible();
  await expect(page.getByText("For payment queries, reach out to")).toBeVisible();
});

test("checkout rate limits show calm retry guidance instead of a raw server error", async ({ page }, testInfo) => {
  await page.route("**/api/submissions", async (route) => {
    await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "Too many requests. Please try again shortly." }) });
  });
  const suffix = testInfo.project.name.replace(/\W/g, "").toLowerCase();
  await page.goto("/submit");
  await page.getByRole("radio", { name: /^Website/ }).check();
  await page.getByRole("button", { name: "Build My Listing" }).click();
  await page.getByLabel("Website name").fill(`Busy Checkout ${suffix}`);
  await page.getByLabel("Category", { exact: true }).selectOption("developer-tools");
  await page.getByLabel("Short description").fill("A fictional listing used to verify customer-friendly checkout recovery guidance.");
  await page.getByLabel("Destination URL").fill(`https://example.com/busy-checkout-${suffix}`);
  await page.getByLabel("Email").fill(`busy-checkout-${suffix}@example.com`);
  await page.getByRole("button", { name: "Choose My Position" }).click();
  await page.getByRole("button", { name: /Enter the Board/ }).click();

  const checkoutAlert = page.locator(".submit-listing-wizard__message[role='alert']");
  await expect(checkoutAlert).toContainText("no payment was started");
  await expect(checkoutAlert).not.toContainText("Too many requests");
});

test("discover search and taxonomy navigation preserve sponsored discovery", async ({ page }) => {
  await page.goto("/discover?query=Aamra&categorySlug=skincare-beauty&subcategorySlug=sunscreen");
  await expect(page.getByRole("heading", { name: "Explore the board." })).toBeVisible();
  await expect(page.getByText("Aamra Leaf Mineral Sunscreen", { exact: true })).toBeVisible();
  const destination = page.getByRole("link", { name: "Aamra Leaf Mineral Sunscreen", exact: true }).first();
  await expect(destination).toHaveAttribute("href", "https://aamra-leaf-mineral-sunscreen.example/");
  await expect(destination).toHaveAttribute("target", "_blank");
  const [visitRequest, externalPage] = await Promise.all([
    page.waitForRequest((request) => request.url().includes("/api/listings/") && request.url().endsWith("/click")),
    page.waitForEvent("popup"),
    destination.click(),
  ]);
  expect(visitRequest.method()).toBe("POST");
  await externalPage.close();
  await page.goto("/category/skincare-beauty/sunscreen");
  await expect(page.getByRole("heading", { name: "Sunscreen", exact: true })).toBeVisible();
  await expect(page.getByText("Aamra Leaf Mineral Sunscreen", { exact: true })).toBeVisible();
});

test("legacy website and richer product detail pages remain crawlable", async ({ page, isMobile }) => {
  await page.goto("/category/developer-tools");
  await expect(page.getByRole("heading", { name: "Developer Tools" })).toBeVisible();
  await page.goto("/product/northstar-ai");
  await expect(page.getByRole("heading", { name: "Northstar AI", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sponsored ranking" })).toBeVisible();
  await page.goto("/product/aamra-leaf-mineral-sunscreen");
  await expect(page.getByRole("heading", { name: "Aamra Leaf Mineral Sunscreen", exact: true })).toBeVisible();
  await expect(page.getByText("Health product information")).toBeVisible();
  if (isMobile) await expect(page.getByRole("navigation", { name: /Actions for Aamra Leaf/ })).toBeVisible();
  else await expect(page.getByRole("link", { name: /See the Product/i }).first()).toBeVisible();
});

test("product detail stays usable at the specified mobile viewports", async ({ page }) => {
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/product/aamra-leaf-mineral-sunscreen");
    const actions = page.getByRole("navigation", { name: /Actions for Aamra Leaf/ });
    await expect(actions).toBeVisible();
    const layout = await page.evaluate(() => {
      const actionBox = document.querySelector("[aria-label^='Actions for']")?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        actionHeight: actionBox?.height || 0,
        actionBottom: actionBox?.bottom || 0,
        viewportHeight: window.innerHeight,
      };
    });
    expect(layout.overflow).toBeLessThanOrEqual(1);
    expect(layout.actionHeight).toBeGreaterThanOrEqual(44);
    expect(layout.actionBottom).toBeLessThanOrEqual(layout.viewportHeight + 1);
  }
});
