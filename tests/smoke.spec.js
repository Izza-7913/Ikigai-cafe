// Ikigai Café — smoke tests run against every deployed environment.
// They check what a customer needs to work, and pass on both v1 (everyday)
// and v2 (Christmas) homepages, so they gate releases AND rollbacks.
const { test, expect } = require("@playwright/test");

// Known, accepted gaps that should not block a release.
// (The site has no favicon yet, so browsers' automatic /favicon.ico request 404s.)
const IGNORED_PATHS = ["/favicon.ico"];

// Record JavaScript errors and failed requests to our own site, so any test
// fails if the page throws or a file it needs is missing.
test.beforeEach(async ({ page }, testInfo) => {
  const problems = [];
  page.on("pageerror", (err) => problems.push(`JS error: ${err.message}`));
  page.on("response", (res) => {
    const url = new URL(res.url());
    const ownSite = url.origin === new URL(page.url() || res.url()).origin;
    if (ownSite && res.status() >= 400 && !IGNORED_PATHS.includes(url.pathname)) {
      problems.push(`HTTP ${res.status()}: ${url.pathname}`);
    }
  });
  testInfo.problems = problems;
  const response = await page.goto("/");
  expect(response.status(), "homepage HTTP status").toBe(200);
});

test.afterEach(async ({}, testInfo) => {
  if (testInfo.problems) {
    expect(testInfo.problems, "JavaScript errors or missing files on the page").toEqual([]);
  }
});

test("homepage loads with the Ikigai brand and title", async ({ page }) => {
  await expect(page).toHaveTitle(/Ikigai/);
  await expect(page.locator("#hero-title")).toHaveText("Ikigai");
  await expect(page.locator(".brand")).toBeVisible();
});

test("menu section shows items with prices", async ({ page }) => {
  const cards = page.locator(".menu-card");
  expect(await cards.count(), "number of menu items").toBeGreaterThanOrEqual(4);
  for (const card of await cards.all()) {
    await expect(card.locator(".menu-item-name")).not.toBeEmpty();
    await expect(card.locator(".price").last()).toHaveText(/^\$\d+\.\d{2}$/);
  }
});

test("every navigation link scrolls to its section", async ({ page, isMobile }) => {
  for (const id of ["menu", "about", "visit", "home"]) {
    if (isMobile) {
      // On phones the links are inside the hamburger menu.
      await page.locator(".nav-toggle").click();
    }
    await page.locator(`.nav-link[href="#${id}"]`).click();
    await expect(page.locator(`#${id}`)).toBeInViewport();
  }
});

test("mobile hamburger menu opens and closes", async ({ page, isMobile }) => {
  test.skip(!isMobile, "hamburger menu only exists on small screens");
  const toggle = page.locator(".nav-toggle");
  const nav = page.locator("#primary-navigation");
  await expect(nav).toBeHidden();
  await toggle.click();
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(nav).toBeHidden();
});

test("contact form rejects empty input and accepts valid input", async ({ page }) => {
  const status = page.locator("#form-status");
  await page.locator("#contact-form button[type=submit]").click();
  await expect(status).toHaveClass(/is-error/);

  await page.fill("#contact-name", "Smoke Test");
  await page.fill("#contact-email", "smoke@test.example");
  await page.fill("#contact-message", "Automated check from GitHub Actions.");
  await page.locator("#contact-form button[type=submit]").click();
  await expect(status).toHaveClass(/is-success/);
});

test("promo announcement bar (if present) can be dismissed", async ({ page }) => {
  const bar = page.locator("#holiday-announcement");
  test.skip((await bar.count()) === 0, "no promo bar in this version");
  await expect(bar).toBeVisible();
  await page.locator("#dismiss-announcement").click();
  await expect(bar).toBeHidden();
});

test("stylesheet and script load successfully", async ({ page, request }) => {
  for (const asset of ["styles.css", "script.js"]) {
    const res = await request.get(asset);
    expect(res.status(), `${asset} HTTP status`).toBe(200);
  }
});
