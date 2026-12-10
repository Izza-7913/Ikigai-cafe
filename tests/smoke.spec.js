// Ikigai Café — smoke tests run against every deployed environment.
// They check what a customer needs to work, and pass on v1 (everyday), v2 and
// v2.1 (Christmas, with the promo feature flag ON or OFF), so they gate releases AND rollbacks.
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
  // Versions with the promo feature flag (v2.1+) decide what to show after asking
  // /api/flags; wait for that so every test sees the final page.
  if (await page.locator("html[data-promo]").count()) {
    await expect(page.locator("html")).toHaveAttribute("data-promo-checked", "true");
  }
});

// Reads the live promo flag the same way the website does.
async function promoFlag(request) {
  const res = await request.get("api/flags");
  expect(res.status(), "/api/flags HTTP status").toBe(200);
  const body = await res.json();
  expect(typeof body.merryIkigaiPromo, "/api/flags returns a true/false flag").toBe("boolean");
  return body.merryIkigaiPromo;
}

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
    // The price the customer pays: the discounted price if the promo is showing,
    // otherwise the normal one. Either way it must be visible and look like a price.
    const discounted = card.locator(".price");
    const payPrice = (await discounted.last().isVisible()) ? discounted.last() : card.locator(".price-original");
    await expect(payPrice).toBeVisible();
    await expect(payPrice).toHaveText(/^\$\d+\.\d{2}$/);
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
  test.skip(!(await bar.isVisible()), "promo is switched off by its feature flag");
  await expect(bar).toBeVisible();
  await page.locator("#dismiss-announcement").click();
  await expect(bar).toBeHidden();
});

test("discount is shown only when the promo feature flag is ON", async ({ page, request }) => {
  test.skip((await page.locator("html[data-promo]").count()) === 0, "no promo feature flag in this version");
  const promoOn = await promoFlag(request);
  testInfoNote(`merry-ikigai-promo flag is ${promoOn ? "ON" : "OFF"}`);

  await expect(page.locator("html")).toHaveAttribute("data-promo", promoOn ? "on" : "off");
  const promoParts = {
    "promo announcement bar": page.locator("#holiday-announcement"),
    "-20% deal ribbons": page.locator(".deal-ribbon").first(),
    "discounted prices": page.locator(".price-group .price").first(),
    "'20% Off All Drinks' heading": page.locator(".promo-only").first(),
  };
  for (const [name, locator] of Object.entries(promoParts)) {
    if (promoOn) await expect(locator, `${name} should be visible`).toBeVisible();
    else await expect(locator, `${name} should be hidden`).toBeHidden();
  }
  // The rest of the Christmas page is always there, whatever the flag says
  await expect(page.locator(".holiday-combo-banner")).toBeVisible();
  await expect(page.locator(".menu-item-name", { hasText: "Peppermint Mocha" })).toBeVisible();
});

// Adds a note to the test report (shows which way the flag was set during the run).
function testInfoNote(text) {
  test.info().annotations.push({ type: "flag", description: text });
}

test("stylesheet and script load successfully", async ({ page, request }) => {
  for (const asset of ["styles.css", "script.js"]) {
    const res = await request.get(asset);
    expect(res.status(), `${asset} HTTP status`).toBe(200);
  }
});
