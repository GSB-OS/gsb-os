import { expect, test } from "@playwright/test";

const MODULES = [
  { path: "/announcements", name: "Announcements" },
  { path: "/events", name: "Events" },
  { path: "/marketplace", name: "Marketplace" },
  { path: "/rideshare", name: "Rideshare" },
];

test.describe("site pages", () => {
  test("home page renders as a placeholder", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("main").getByText("Placeholder").first()).toBeVisible();
  });

  test("main navigation opens Academics", async ({ page, isMobile }) => {
    // The header nav is hidden below 768px and the prototype has no phone menu yet.
    test.skip(isMobile, "no navigation menu at phone width yet");
    await page.goto("/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Academics" }).click();
    await expect(page).toHaveURL(/\/academics$/);
    await expect(page.getByRole("heading", { level: 1, name: "Course catalog" })).toBeVisible();
  });

  for (const m of MODULES) {
    test(`${m.name} placeholder page renders`, async ({ page }) => {
      await page.goto(m.path);
      await expect(page.getByRole("heading", { level: 1, name: m.name })).toBeVisible();
      await expect(page.getByText("Coming soon")).toBeVisible();
      await page.getByRole("main").getByRole("link", { name: "See Academics" }).click();
      await expect(page).toHaveURL(/\/academics$/);
    });
  }

  test("an unknown module shows the not-found page", async ({ page }) => {
    await page.goto("/not-a-module");
    await expect(page.getByText("We couldn't find that page")).toBeVisible();
  });
});

test.describe("layout", () => {
  const PAGES = ["/", "/academics", "/academics/courses/stramgt-353", "/academics/courses/acct-210", "/events"];

  for (const path of PAGES) {
    test(`no horizontal scroll on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    });
  }

  test("dark mode gives the page a dark background", async ({ page }) => {
    // Relative luminance of a computed rgb() color, 0 for black and 1 for white.
    const bodyLuminance = () =>
      page.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number);
        const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      });

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/academics");
    expect(await bodyLuminance()).toBeGreaterThan(0.8);

    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(bodyLuminance).toBeLessThan(0.1);
    await expect(page.getByRole("heading", { level: 1, name: "Course catalog" })).toBeVisible();
  });
});
