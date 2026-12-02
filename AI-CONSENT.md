# AI-CONSENT.md

## AI usage

- AI used only to process existing academic information.
- No live interaction between users and AI.
- Information entered on GSB OS is never sent to Claude.
- This includes accounts, reviews, tips, Marketplace listings and rides.
- No separate AI consent requested from website users.

## Information sent to Claude

- Course code, title and category.
- Registrar information.
- Student evaluation comments and ratings.
- Course term and instructor information.
- Syllabus text.
- No student identifiers included in the evaluation export.

## Transparency

- Footnotes under "What students say" and "From the syllabus".
- Sources identified in the "At a glance" section.
- AI summaries mentioned on the About page.

## Claude account

- Each team member uses their own personal Claude Code subscription.
- Consumer data terms apply.
- Training depends on account privacy settings.
- According to the existing documentation, retention is up to five years with training enabled and 30 days without training.
- Raw academic exports are kept outside Git.

## SA-22 decision

- PR #152, December 2, 2026.
- Team accepted the risk of using a personal Claude subscription for the class project.
- Only course-level material is processed.
- Training must be disabled before the next pipeline run.
- Reconsider the decision before processing new academic terms after the class.
- Move to an approved tool with commercial terms if required by Stanford.

## Open questions

- Confirm whether Claude training is disabled.
- Confirm permission to process MyGSB materials using Claude.
- Review the claim that summaries never quote student comments, since the automatic check only rejects matching sequences of 20 or more words.
