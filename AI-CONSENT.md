# AI Consent

We use Claude Code to generate summaries from anonymous MyGSB student evaluations and faculty syllabi. We do not send website users' personal data, reviews, or tips to AI models.

The pipeline currently uses a personal Claude subscription.

Each request covers one course. A comment request sends the term, the instructors, the three ratings, the respondent's background in the subject and the comment text. It leaves out the month and career relevance, and the export has no student identifiers. A syllabus request sends the course, term, instructors and syllabus text. The model is told never to repeat emails or phone numbers from these sources, and any output that contains one is refused (SA-40).

According to Anthropic's privacy policies:
- Consumer data may be used for training when model improvement is enabled.
- Training-enabled data may be retained for up to 5 years.
- With training disabled, standard retention is 30 days.
- Safety-flagged content may be retained longer.
- Commercial and API terms generally exclude customer content from training.

The training setting is available at claude.ai/settings/data-privacy-controls. We still need to verify the setting on the account used by our pipeline and confirm permission to process the source materials.

We now display an "About these summaries" note on course pages (#93). It explains that the summaries are AI-generated, where the information comes from, and their limitations. On 2026-12-02 Bruno removed that note. A line under the comment summary still says it was summarized by AI, and At a glance tiles name their source ("Student comments", "Syllabus" or "Registrar").

We believe transparency is important, while permission to process the original materials must be addressed separately.
