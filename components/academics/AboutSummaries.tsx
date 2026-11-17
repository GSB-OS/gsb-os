// The "About these summaries" disclosure on course pages: where the AI text
// comes from, what it may get wrong and what it never uses. Plan in
// AI-CONSENT.md.

/** Anchor for the "About these summaries" link under the At a glance tiles. */
export const ABOUT_SUMMARIES_ID = "about-these-summaries";

// When scripts/academics/summarize_comments.py and summarize_syllabi.py last
// ran for every course. Update it when you run them again.
const LAST_GENERATED = "Tue, Nov 10, 2026";

export default function AboutSummaries() {
  return (
    <details className="about-ai" id={ABOUT_SUMMARIES_ID}>
      <summary>About these summaries</summary>
      <div className="about-ai__body">
        <p>
          Claude, an AI model made by Anthropic, wrote the AI summary, the tiles marked Students say (AI) and the facts
          under From the syllabus. It worked from two sources: the anonymous comments students left in the official
          MyGSB course evaluations, and the syllabus posted on MyGSB.
        </p>
        <p>
          AI can get things wrong or leave things out. Before you choose a course, check the official evaluations on
          MyGSB and the syllabus for your section.
        </p>
        <p>
          No student&apos;s name or personal data is used. The evaluation comments are anonymous, and nothing you do on
          GSB OS is sent to Claude.
        </p>
        <p className="muted">Last generated {LAST_GENERATED}.</p>
      </div>
    </details>
  );
}
