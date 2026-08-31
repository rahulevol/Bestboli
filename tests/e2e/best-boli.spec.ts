import { expect, test } from "@playwright/test";

test("homepage loads with responsive navigation and the open sponsored leaderboard", async ({ page, isMobile }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
  await page.goto("/");
  const rankingPreview = page.getByRole("complementary", { name: "Live ranking preview" });
  await expect(rankingPreview).toBeVisible();
  const [previewBox, viewport] = await Promise.all([
    rankingPreview.boundingBox(),
    page.evaluate(() => ({ height: window.innerHeight })),
  ]);
  expect(previewBox?.y).toBeLessThan(viewport.height);
  await expect(page.getByRole("heading", { name: /Bid for attention/i })).toBeVisible();
  await expect(page.locator("#home-board-heading")).toContainText(/Who owns.*internet/i);
  await expect(page.getByRole("heading", { name: /What's actually getting clicked/i })).toBeAttached();
  if (isMobile) {
    const menuButton = page.getByRole("button", { name: "Open navigation" });
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    const menu = page.getByRole("dialog", { name: "Site navigation" });
    await expect(menu).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menuButton).toBeFocused();
    await expect(menu).toBeHidden();
  }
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
  await expect(page.getByRole("heading", { name: /Find something worth your attention/i })).toBeVisible();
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

test("discover keyboard search shortcut focuses and clears the board search", async ({ page }) => {
  await page.goto("/discover?query=Northstar");
  const search = page.getByLabel("Search the board");
  await expect(search).toBeVisible();
  await expect.poll(async () => {
    await page.keyboard.press("/");
    return search.evaluate((input) => input === document.activeElement);
  }).toBe(true);
  await expect(search).toHaveValue("Northstar");
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("");
});

test("the dedicated leaderboard destination keeps paid order and filters visible", async ({ page }) => {
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: "The board." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Leaderboard filters" })).toBeVisible();
  await expect(page.getByTestId("leaderboard-row").first()).toBeVisible();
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
