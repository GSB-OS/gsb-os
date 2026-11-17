import { expect, test } from "@playwright/test";
import type { CourseSummary } from "../../lib/academics/types";
import { bySlug, cardSlugs, cards, countLine, courses, openCatalog } from "./helpers";

const sorted = (xs: string[]) => [...xs].sort();

test.describe("course catalog", () => {
  test("renders every course with the stats strip and a course count", async ({ page }) => {
    await openCatalog(page);
    await expect(page.getByRole("heading", { level: 1, name: "Course catalog" })).toBeVisible();
    await expect(page.getByText("MBA courses", { exact: true })).toBeVisible();
    await expect(countLine(page, courses.length)).toBeVisible();
    await expect(cards(page)).toHaveCount(courses.length);
    expect(sorted(await cardSlugs(page))).toEqual(sorted(courses.map((c) => c.slug)));
  });

  test("search by course code narrows the list to that course", async ({ page }) => {
    const search = await openCatalog(page);
    await search.fill("STRAMGT 353");
    await expect(countLine(page, 1)).toBeVisible();
    expect(await cardSlugs(page)).toEqual(["stramgt-353"]);

    // The code also matches without the space.
    await search.fill("stramgt353");
    await expect(countLine(page, 1)).toBeVisible();
    expect(await cardSlugs(page)).toEqual(["stramgt-353"]);
  });

  test("search by subject keeps only matching courses", async ({ page }) => {
    const search = await openCatalog(page);
    await search.fill("STRAMGT");
    await expect(countLine(page, courses.length)).toHaveCount(0);
    const slugs = await cardSlugs(page);
    const stramgt = courses.filter((c) => c.code.startsWith("STRAMGT ")).map((c) => c.slug);
    expect(slugs.length).toBeLessThan(courses.length);
    expect(slugs).toEqual(expect.arrayContaining(stramgt));
    await expect(countLine(page, slugs.length)).toBeVisible();
  });

  test("a search with no match shows the empty state and clear filters resets it", async ({ page }) => {
    const search = await openCatalog(page);
    await search.fill("no such course anywhere");
    await expect(countLine(page, 0)).toBeVisible();
    await expect(page.getByText("No courses match")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(search).toHaveValue("");
    await expect(cards(page)).toHaveCount(courses.length);
  });

  const toggles: { label: string; keep: (c: CourseSummary) => boolean; cardText?: string }[] = [
    { label: "No final exam", keep: (c) => c.official?.final_exam === false, cardText: "No final" },
    { label: "Group project", keep: (c) => c.official?.group_project === true, cardText: "Group project" },
    { label: "No cold-call mentions", keep: (c) => !c.top_signals.includes("cold_calling") },
    { label: "AI tools allowed", keep: (c) => c.ai_policy === "allowed" },
    { label: "Has AI summary", keep: (c) => c.has_insights, cardText: "AI summary" },
  ];

  for (const t of toggles) {
    test(`"${t.label}" toggle shows exactly the matching courses`, async ({ page }) => {
      const expected = courses.filter(t.keep).map((c) => c.slug);
      expect(expected.length, "the data should have some matching courses").toBeGreaterThan(0);
      expect(expected.length, "the filter should narrow the list").toBeLessThan(courses.length);

      await openCatalog(page);
      const button = page.getByRole("button", { name: t.label, exact: true });
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(countLine(page, expected.length)).toBeVisible();
      expect(sorted(await cardSlugs(page))).toEqual(sorted(expected));
      if (t.cardText) {
        await expect(cards(page).filter({ hasNotText: t.cardText })).toHaveCount(0);
      }

      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(countLine(page, courses.length)).toBeVisible();
    });
  }

  test("category tab shows only core courses", async ({ page }) => {
    const expected = courses.filter((c) => c.category === "Core").map((c) => c.slug);
    await openCatalog(page);
    const tab = page.getByRole("tab", { name: "Core", exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(countLine(page, expected.length)).toBeVisible();
    expect(sorted(await cardSlugs(page))).toEqual(sorted(expected));
  });

  test("quarter filter shows only courses offered that quarter", async ({ page }) => {
    const expected = courses.filter((c) => c.offered_2026_27.includes("Winter")).map((c) => c.slug);
    await openCatalog(page);
    await page.getByLabel("Quarter").selectOption("Winter");
    await expect(countLine(page, expected.length)).toBeVisible();
    expect(sorted(await cardSlugs(page))).toEqual(sorted(expected));
  });

  test("sort by course code orders cards by code", async ({ page }) => {
    await openCatalog(page);
    const byRating = await cardSlugs(page);
    await page.getByLabel("Sort").selectOption("code");
    const expected = [...courses]
      .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
      .map((c) => c.slug);
    await expect.poll(() => cardSlugs(page)).toEqual(expected);
    expect(byRating[0]).not.toBe(expected[0]);
  });

  test("sort by most reviewed puts the most commented courses first", async ({ page }) => {
    await openCatalog(page);
    await page.getByLabel("Sort").selectOption("comments");
    const top = courses.reduce((a, b) => (b.comment_count > a.comment_count ? b : a));
    await expect.poll(async () => (await cardSlugs(page))[0]).toBe(top.slug);
    const counts = (await cardSlugs(page)).map((s) => bySlug.get(s)!.comment_count);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
  });

  test("clicking a card opens its course page", async ({ page }) => {
    const search = await openCatalog(page);
    await search.fill("STRAMGT 353");
    await expect(countLine(page, 1)).toBeVisible();
    await cards(page).first().click();
    await expect(page).toHaveURL(/\/academics\/courses\/stramgt-353$/);
    await expect(page.getByRole("heading", { level: 1, name: bySlug.get("stramgt-353")!.title })).toBeVisible();
  });
});
