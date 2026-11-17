import { expect, test, type Page } from "@playwright/test";
import { courseDetail } from "./helpers";

// STRAMGT 353 has registrar data, a syllabus, evaluations and an AI summary.
// ACCT 516 has evaluations but no syllabus. ACCT 210 has no evaluations at all.
const FULL = "stramgt-353";
const NO_SYLLABUS = "acct-516";
const NO_EVALS = "acct-210";

const TILES = [
  "FINAL EXAM", "MIDTERM", "GROUP PROJECT", "PARTICIPATION", "COLD CALLING", "WORKLOAD",
  "READING LOAD", "CASE METHOD", "GUEST SPEAKERS", "QUANTITATIVE", "AI TOOLS", "ATTENDANCE",
];

/** One "At a glance" tile, found by its name. */
function tile(page: Page, name: string) {
  return page
    .getByRole("region", { name: "At a glance" })
    .getByText(name, { exact: true })
    .locator("xpath=..");
}

test.describe("course page", () => {
  test("shows ratings, At a glance tiles with their sources and the syllabus", async ({ page }) => {
    const c = courseDetail(FULL);
    expect(c.syllabus, "fixture course should have a syllabus").not.toBeNull();
    expect(c.evaluations.length).toBeGreaterThan(0);

    await page.goto(`/academics/courses/${FULL}`);
    await expect(page.getByRole("heading", { level: 1, name: c.title })).toBeVisible();
    await expect(page.getByRole("img", { name: /^Overall rating: \d\.\d out of 5$/ })).toBeVisible();

    const glance = page.getByRole("region", { name: "At a glance" });
    await expect(glance.getByRole("heading", { name: "At a glance" })).toBeVisible();
    for (const name of TILES) await expect(tile(page, name)).toBeVisible();

    // Each tile names the source it came from, best source first.
    if (c.official?.final_exam != null) await expect(tile(page, "FINAL EXAM")).toContainText("Registrar");
    if (c.official?.group_project != null) await expect(tile(page, "GROUP PROJECT")).toContainText("Registrar");
    if (c.syllabus!.cold_calling.status !== "unclear") await expect(tile(page, "COLD CALLING")).toContainText("Syllabus");
    if (c.syllabus!.ai_policy.stance !== "unclear") await expect(tile(page, "AI TOOLS")).toContainText("Syllabus");
    if (c.insights && c.insights.workload.level !== "unclear") {
      await expect(tile(page, "WORKLOAD")).toContainText("Students say (AI)");
    }
    await expect(glance.getByText("Registrar", { exact: true }).first()).toBeVisible();
    await expect(glance.getByText("Syllabus", { exact: true }).first()).toBeVisible();
    await expect(glance.getByText("Students say (AI)", { exact: true }).first()).toBeVisible();

    const syllabus = page.getByRole("region", { name: "From the syllabus" });
    await expect(syllabus).toContainText(c.syllabus!.summary);
    await expect(syllabus.getByRole("heading", { name: "How you're graded" })).toBeVisible();
    await expect(syllabus.getByRole("heading", { name: "Policies" })).toBeVisible();

    const history = page.getByRole("region", { name: "Ratings by term and instructor" });
    await expect(history.getByRole("row")).toHaveCount(c.evaluations.length + 1);

    await expect(page.getByRole("heading", { name: /^AI summary of \d+ comments$/ })).toBeVisible();
  });

  test("a course without a syllabus says so", async ({ page }) => {
    const c = courseDetail(NO_SYLLABUS);
    expect(c.syllabus).toBeNull();

    await page.goto(`/academics/courses/${NO_SYLLABUS}`);
    await expect(page.getByRole("heading", { level: 1, name: c.title })).toBeVisible();
    const syllabus = page.getByRole("region", { name: "From the syllabus" });
    await expect(syllabus).toContainText("No syllabus is posted on MyGSB for this course");
    await expect(syllabus.getByRole("heading", { name: "How you're graded" })).toHaveCount(0);
    await expect(tile(page, "AI TOOLS")).toContainText("No syllabus");
  });

  test("a course with no evaluations shows an empty state", async ({ page }) => {
    const c = courseDetail(NO_EVALS);
    expect(c.evaluations).toHaveLength(0);
    expect(c.comment_count).toBe(0);

    await page.goto(`/academics/courses/${NO_EVALS}`);
    await expect(page.getByRole("heading", { level: 1, name: c.title })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "No official evaluations yet" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Ratings by term and instructor" })).toHaveCount(0);
    await expect(page.getByText("There are no evaluation comments to summarize for this course yet.")).toBeVisible();
    await expect(page.getByText("No comments yet.", { exact: true })).toBeVisible();
    await expect(tile(page, "WORKLOAD")).toContainText("No comments yet");
  });

  test("the breadcrumb goes back to the catalog", async ({ page }) => {
    await page.goto(`/academics/courses/${FULL}`);
    await page.getByRole("main").getByRole("link", { name: "Course catalog" }).click();
    await expect(page).toHaveURL(/\/academics$/);
    await expect(page.getByRole("heading", { level: 1, name: "Course catalog" })).toBeVisible();
  });

  test("an unknown course shows the not-found page", async ({ page }) => {
    await page.goto("/academics/courses/zzz-999");
    await expect(page.getByText("We couldn't find that page")).toBeVisible();
    await page.getByRole("link", { name: "Back to the course catalog" }).click();
    await expect(page).toHaveURL(/\/academics$/);
  });
});
