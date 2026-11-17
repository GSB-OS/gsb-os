// Shared helpers for the end-to-end specs. Expected values are read from the
// same JSON the app is built from, so the tests follow the data when it changes.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import type { CourseDetail, CourseSummary } from "../../lib/academics/types";

const DATA = path.join(__dirname, "..", "..", "data", "academics");

export const courses: CourseSummary[] = JSON.parse(readFileSync(path.join(DATA, "courses.json"), "utf8"));
export const bySlug = new Map(courses.map((c) => [c.slug, c]));

export function courseDetail(slug: string): CourseDetail {
  return JSON.parse(readFileSync(path.join(DATA, "courses", `${slug}.json`), "utf8"));
}

/** Course cards are the links to course pages inside the main landmark. */
export function cards(page: Page) {
  return page.getByRole("main").locator('a[href^="/academics/courses/"]');
}

/** Slugs of the visible course cards, in the order they are shown. */
export async function cardSlugs(page: Page): Promise<string[]> {
  return cards(page).evaluateAll((links) => links.map((a) => (a.getAttribute("href") ?? "").split("/").pop() ?? ""));
}

/** The "N of M courses" line under the filters. */
export function countLine(page: Page, shown: number) {
  return page.getByText(`${shown} of ${courses.length} courses`, { exact: true });
}

/**
 * Open the catalog and wait until React has hydrated the search box, so typing
 * and clicking reach the client-side filters.
 */
export async function openCatalog(page: Page) {
  await page.goto("/academics");
  const search = page.getByLabel("Search courses");
  await expect(search).toBeVisible();
  await expect
    .poll(() => search.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))))
    .toBe(true);
  return search;
}
