# 01-all-pages: Academics User Testing

## Test Details

**Date:** November 17, 2026  
**Tester:** MBA1 student (not part of our team)  
**Conducted by:** Bruno  
**Device:** Desktop and phone, including dark mode  
**Account:** Signed-in student  
**Tasks completed:** Yes  
**Duration:** 30 minutes

## Tasks Given to the Tester

I asked the tester to explore the Academics section and complete the following tasks without guidance:

1. Find courses by code, title, and instructor using the catalog.
2. Use filters and sorting to narrow down courses, including trying a search with no results.
3. Open a course page and review the ratings, syllabus information, and AI summary to decide whether to take the course.
4. Use the course planner to add courses and sections and check graduation progress.
5. Find upcoming academic deadlines and events.
6. Find professors using the available filters and sorting options.
7. Repeat the main tasks on a phone in dark mode.

## Test Results

The tester completed all tasks successfully without assistance. All seven Academics pages loaded correctly, and we found no broken functionality or horizontal scrolling on mobile.

### What Worked Well

- **Course catalog:** Searching by course code, title, and instructor worked well. For example, searching "Demarzo" returned FINANCE 350 and 351. Filters and sorting were intuitive, and searches with no results displayed a useful empty state with an option to clear filters.
- **Course pages:** The tester found the combination of official ratings, syllabus details, AI summaries, and instructor notes useful when evaluating courses.
- **Course planner:** The first-year core was already populated, the different sections displayed their days and times, and graduation requirements were easy to understand.
- **Deadlines and calendar:** The upcoming deadlines and countdowns were helpful for identifying what needed attention.
- **Professors:** The filters and sorting options made it easy to find instructors.

## Issues Identified

Although all tasks were completed, we identified five areas where the experience could be improved.

### 1. Raw Registrar Text in Course Details (High)

Some "At a glance" tiles displayed raw Registrar information, such as "8 Group 8 Individual Projects/Papers." This was difficult to read, especially on mobile, where the text wrapped across several lines. There was also inconsistent wording, with some fields showing "No" and others "No Exam."

**Improvement:** Display simple "Yes" or "No" values as the main text, keeping the original Registrar information in a smaller description.

### 2. Too Much Scrolling on Mobile (High)

On course pages, three separate rating cards occupied a lot of vertical space. As a result, students had to scroll through approximately two screens before reaching the "At a glance" section, which contains some of the most useful course information.

**Improvement:** Combine the ratings into a more compact section or move "At a glance" above the ratings on mobile.

### 3. Unnecessary "Generated" Badge (Medium)

The AI summary section included a "Generated" badge next to "AI summary of 62 comments." The label didn't provide any additional useful information.

**Improvement:** Remove the badge or replace it with the date when the summary was generated.

### 4. Irrelevant Calendar Events (Medium)

The calendar displayed some events that were irrelevant to MBA students, such as PhD dissertation deadlines. It also opened on Summer 2026 MSx dates instead of the current academic quarter.

**Improvement:** Open the calendar on the current quarter and hide PhD-specific events by default.

### 5. Minor Inconsistencies (Low)

We also found a few smaller issues:

- Syllabus headers used inconsistent academic-year formatting and abbreviated professor names.
- FINANCE 350 showed grading weights of 33% and 66%, totaling 99%, while the Registrar listed 33% and 67%.
- The course planner used "Delete" where "Remove from plan" would be clearer.

**Improvement:** Standardize the formatting, correct the grading weights, and update the button label.

## Issues Filed

| Priority | Issue |
|---|---|
| High | #107: Raw Registrar text in "At a glance" |
| High | #108: Excessive scrolling on mobile course pages |
| Medium | #109: Unnecessary "Generated" badge |
| Medium | #110: Irrelevant calendar events and incorrect default quarter |
| Low | #106: Inconsistent formatting and labels |

## What We Changed

We addressed all five issues identified during testing in **PR #PR_NUMBER**, with before-and-after screenshots included in the PR.

The two most important changes were:

1. **Simplifying the "At a glance" tiles:** Making course information easier to read and understand, especially on smaller screens.
2. **Improving the mobile course page layout:** Reducing the amount of scrolling required to reach important course information.

We also cleaned up the AI summary labels, improved the calendar defaults and event filtering, and fixed the smaller formatting inconsistencies.

## Accessibility and Usability

I also checked the pages on desktop and mobile, including dark mode. Everything displayed correctly, with no visible layout issues or horizontal scrolling.

The main usability findings were related to information hierarchy, clarity, and consistency. The changes focused on helping students find relevant information faster and making the interface easier to navigate.

A full WCAG 2.2 AA audit, including keyboard navigation, contrast measurements, and screen-reader testing, is still needed.

## Overall Takeaways

The test went well. The tester was able to complete every task without help, and the main Academics workflows worked as expected.

The most useful feedback was about how information was presented. Even when a feature works correctly, its layout and wording can make it harder for students to find what they need.

We used this feedback to make the course pages more concise, improve the calendar, and make the interface more consistent across the Academics section.
