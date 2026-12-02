# AI consent

We use Claude Code to generate summaries from anonymous MyGSB student evaluations and faculty syllabi. We do not send website users' personal data, reviews, or tips to AI models.

## What reaches Claude

The AI text is generated offline on the module owner's machine. `scripts/academics/summarize_comments.py` summarizes the evaluation comments, and `scripts/academics/summarize_syllabi.py` extracts facts from the syllabi. Both send their requests through `scripts/academics/claude_cli.py`, which runs Claude Code's headless mode (`claude -p`). The results are committed as JSON and loaded into the database, and the site only reads them.

No code under `app/`, `lib/` or `components/` calls a model, and `package.json` has no AI library. Nothing a user types or does on GSB OS is sent to Claude. This covers accounts, course reviews, bidding tips, plans, listings, rides and event sign-ups.

Each request covers one course.

- A comment request sends the course code, the course's title and category, the Registrar's official course attributes and the comments. Each comment carries its term, its instructors, the three ratings the respondent gave and the respondent's background in the subject. The request leaves out the month and the career relevance answer, and the export has no student identifiers.
- A syllabus request sends the course code, term, instructors and syllabus text.

The model is told never to repeat emails or phone numbers from these sources, and any output that contains one is refused (security audit SA-40, PR #153). AI-SAFETY.md describes these guards in full.

## Whether users need to consent

We do not ask users for consent to AI processing, because the site does not process any user's data with AI. The summaries are written in advance from anonymous evaluation comments and posted syllabi, and no feature on the site sends a user's input to a model. Users only read the results. For that reason we label the AI text where it appears, as described in the next section.

The open consent question concerns the source material. Students wrote the comments in MyGSB course evaluations, and faculty wrote the syllabi. Both come from systems that need a Stanford login. We have not yet confirmed that we have permission to process this material with Claude.

## What users are told and where

- On a course page, the "What students say" panel holds the AI summary, including the instructor cards. It ends with a small line: "Summarized by AI from N anonymous evaluation comments. It paraphrases and never quotes."
- The "From the syllabus" section ends with "Facts extracted by AI from the syllabus posted on MyGSB. The syllabus for your section is the final word."
- Each At a glance tile names its source at the bottom: "Student comments" for a value from the AI summary, "Syllabus" for a value from the AI-extracted syllabus facts, or "Registrar" for official data. The tiles do not say AI themselves.
- The catalog has a "Has AI summary" filter.
- The public /about page says course pages include "AI summaries of student comments, and facts from the syllabus."

## The Claude account

The pipeline currently uses a personal Claude subscription. `claude_cli.py` removes API keys from each call's environment, so every request runs under that subscription's consumer terms.

According to Anthropic's privacy policies:
- Consumer data may be used for training when model improvement is enabled.
- Training-enabled data may be retained for up to 5 years.
- With training disabled, standard retention is 30 days.
- Safety-flagged content may be retained longer.
- Commercial and API terms generally exclude customer content from training.

The training setting is available at claude.ai/settings/data-privacy-controls. We still need to verify the setting on the account used by our pipeline and confirm permission to process the source materials. The security audit tracks both as SA-22, which is still open.

PR #152 would record a decision on SA-22 (issue #62), and it has not been merged yet. It proposes keeping the pipeline on the personal subscription for now as an accepted risk. Under that proposal, model training would be turned off before the next pipeline run. The decision would be revisited before the pipeline runs on new terms after the class ends, or as soon as Stanford's guidance says this material needs an approved tool. Until PR #152 merges, no decision on SA-22 is recorded on main.

## Decision history

- **2026-11-17, PR #64.** The first version of this document said the summaries were labeled "Students say (AI)" and planned an "About these summaries" note.
- **2026-11-17, PR #93.** Course pages gained the "About these summaries" note. It said that Claude, an AI model made by Anthropic, wrote the AI summary, the tiles marked "Students say (AI)" and the syllabus facts. It named the two sources, said that AI can get things wrong and asked students to check the official evaluations and their section's syllabus. It also said that no student's name or personal data is used and that nothing a user does on GSB OS is sent to Claude.
- **2026-12-02, PR #153.** The prompts began asking for plain text with no emails or phone numbers, and the summarizers began refusing any output that contains one (SA-40).
- **2026-12-02, PR #150.** Bruno removed the "About these summaries" note, the "Some tiles are written by AI" line, the "AI summary" heading and the "AI summary" chip on catalog cards. The tile source "Students say (AI)" became "Student comments". The small line under the summary stayed. The page no longer says that nothing a user does is sent to Claude. That statement is still true of the code.
- **Pending, PR #152.** The decision on the personal Claude subscription (SA-22), described above.

We believe transparency is important, while permission to process the original materials must be addressed separately.

## Decision (2026-12-02, security audit SA-22, issue #62)

Bruno, the Academics owner, decided to keep running the pipeline on his personal Claude subscription for now. This is an accepted risk for the class project, not a finding that the setup is approved:

- **Still unverified:** whether model training is off on that account, and whether Stanford's guidance on AI tools allows this material (anonymous evaluation comments and faculty syllabi from SUNet-only systems).
- **What limits the risk:** only course-level material goes to Claude. It's anonymous comments and syllabus text, never website users' data, reviews or tips. The raw exports stay on the owner's machine and out of git (`data/academics/README.md`), and the prompts treat the material as data, not instructions (SA-21).
- **To do:** turn model training off at claude.ai/settings/data-privacy-controls before the next pipeline run.
- **When to revisit:** before the pipeline runs on new terms after the class ends, or as soon as Stanford's guidance says this material needs an approved tool. Then switch to that tool or to the API under commercial terms, which exclude content from training.
