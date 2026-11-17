import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getGsbgen390Sponsors, getProfessorSlugs } from "@/lib/academics/static-data";
import { QUARTERS_390, QUARTER_LABEL } from "@/lib/academics/gsbgen390";
import Deadlines from "./Deadlines";
import SponsorDirectory from "./SponsorDirectory";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Independent study (GSBGEN 390)" };

// Signed-in students only, so each page renders per request.
export const dynamic = "force-dynamic";

// The guide (docs/modules/academics-gsbgen-390.md) gives no MyGSB address. Put
// it here to turn "Read the official rules on MyGSB" into a link.
const MYGSB_URL: string | null = "https://mygsb.stanford.edu/group/mygsb/academics/gsbgen-390-individual-research-project";

const HOURS = [1, 2, 3, 4].map((units) => ({ units, hours: units * 3 }));

const FACTS = [
  { value: "1–4", label: "Units per quarter", hint: "You pick the units to match the workload." },
  { value: "~3 h", label: "A week per unit", hint: "Over the 10 weeks of the quarter." },
  { value: "4", label: "Units max toward your degree", hint: "Counts all independent study, GSBGEN 390 included." },
  { value: "Pass/Fail", label: "Grading", hint: "No letter grade. You can repeat it within the cap." },
];

export default async function Gsbgen390Page() {
  await requireUser("/academics/gsbgen-390");
  const [data, professorSlugs] = await Promise.all([getGsbgen390Sponsors(), getProfessorSlugs()]);

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / GSBGEN 390
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">GSBGEN 390 · 2026-27</p>
          <h1 className="gso-pagehead__title">Independent study</h1>
          <p className="gso-pagehead__lede">
            Spend a quarter researching an academic question you choose, with a GSB professor as your sponsor. You apply
            with a proposal, on its own timeline, separate from the elective lottery.
          </p>
          <p className={`small ${styles.official}`}>
            {MYGSB_URL
              ? <a className="gso-link" href={MYGSB_URL}>Read the official rules on MyGSB</a>
              : "Read the official rules on MyGSB"}
            <span className="muted"> (GSBGEN 390 Individual Research Project, SUNet login). Rules and dates change each year.</span>
          </p>
        </div>
      </div>

      <div className={styles.facts}>
        {FACTS.map((f) => (
          <div key={f.label} className="stat">
            <div className={`stat__value ${styles.factValue}`}>{f.value}</div>
            <div className="stat__label">{f.label}</div>
            <p className={`tiny ${styles.factHint}`}>{f.hint}</p>
          </div>
        ))}
      </div>

      <section className="section" aria-labelledby="deadlines">
        <h2 id="deadlines" className="heading-2">Proposal deadlines</h2>
        <Deadlines />
        <p className="small muted" style={{ margin: 0 }}>
          Deadlines are strict and late proposals aren&apos;t accepted. The online form can&apos;t save a draft, so write
          your proposal in a doc first.
        </p>
      </section>

      <section className="section" aria-labelledby="rules">
        <h2 id="rules" className="heading-2">Who can do one</h2>
        <div className="two-col">
          <div className="gso-card">
            <h3 className="heading-3" style={{ margin: 0 }}>Students</h3>
            <ul className="list">
              <li>MBA2 students can apply in any quarter while in good academic standing.</li>
              <li>MBA1 students can apply in Spring only, and extra eligibility rules apply. MyGSB suggests waiting for your second year.</li>
              <li>MSx students can apply after their first quarter while in good academic standing.</li>
            </ul>
          </div>
          <div className="gso-card">
            <h3 className="heading-3" style={{ margin: 0 }}>Weekly hours by units</h3>
            <div className="hbars">
              {HOURS.map((h) => (
                <div key={h.units} className="hbar">
                  <span>{h.units === 1 ? "1 unit" : `${h.units} units`}</span>
                  <div className="hbar__track"><div className="hbar__fill" style={{ width: `${(h.hours / 12) * 100}%` }} /></div>
                  <span className="hbar__value">{h.hours} h</span>
                </div>
              ))}
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>About 3 hours a week for each unit, over 10 weeks.</p>
          </div>
          <div className="gso-card">
            <h3 className="heading-3" style={{ margin: 0 }}>Sponsors</h3>
            <p style={{ margin: 0 }}>
              Any current GSB professor can sponsor: tenure-line and emeritus professors, and university professors with a
              GSB courtesy appointment. Lecturers can sponsor only in a quarter when they&apos;re teaching at the GSB.
            </p>
          </div>
          <div className="gso-card">
            <h3 className="heading-3" style={{ margin: 0 }}>What isn&apos;t allowed</h3>
            <ul className="list">
              <li>Repeating a GSB elective offered the same year</li>
              <li>Credit for a startup, a job, an internship, consulting, case competitions, or CA or RA work</li>
              <li>Work owed to an outside company, or aimed at getting hired there</li>
              <li>Any pay, including equity or a job offer</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="apply">
        <h2 id="apply" className="heading-2">How to apply</h2>
        <ol className={styles.steps} role="list">
          <li className={styles.step}>
            <div className={styles.stepBody}>
              <h3 className="heading-3" style={{ margin: 0 }}>Pick an academic question</h3>
              <p>Frame a precise research question and the gap in what&apos;s known, in one sentence.</p>
            </div>
          </li>
          <li className={styles.step}>
            <div className={styles.stepBody}>
              <h3 className="heading-3" style={{ margin: 0 }}>Find a sponsor</h3>
              <p>
                Start with professors you&apos;ve taken courses with, ask faculty for referrals, or search the list
                below. Ask for a short call to agree on scope and how often you&apos;ll meet.
              </p>
            </div>
          </li>
          <li className={styles.step}>
            <div className={styles.stepBody}>
              <h3 className="heading-3" style={{ margin: 0 }}>Write the proposal</h3>
              <p>The form asks for five parts.</p>
              <ul className={`small ${styles.parts}`}>
                <li>A project overview that states the academic question you&apos;re answering</li>
                <li>Background on why you, why this topic, and which GSB courses it builds on</li>
                <li>Goals, with a clear problem statement and how you&apos;ll judge success</li>
                <li>The deliverables you&apos;ll produce and their format, such as a paper, model, toolkit, memo, or presentation</li>
                <li>A timeline of milestones, with the final deliverable due by the first day of finals week</li>
              </ul>
            </div>
          </li>
          <li className={styles.step}>
            <div className={styles.stepBody}>
              <h3 className="heading-3" style={{ margin: 0 }}>Get your sponsor&apos;s OK</h3>
              <p>Send them your draft before you submit, so saying yes is easy, and tell them when you plan to submit.</p>
            </div>
          </li>
          <li className={styles.step}>
            <div className={styles.stepBody}>
              <h3 className="heading-3" style={{ margin: 0 }}>Submit before the deadline</h3>
              <p>
                Paste your proposal into the MyGSB form. Your sponsor approves it, and the MBA or MSx program office
                checks it against the rules. Your sponsor grades the final work.
              </p>
            </div>
          </li>
        </ol>
        <p className="small muted" style={{ margin: 0, maxWidth: "var(--reading-max)" }}>
          Working as a group? Up to 6 students can share a project. Each of you submits a proposal with the same
          description plus your own role. Final deliverables are visible to every professor sponsoring a GSBGEN 390 that
          quarter.
        </p>
      </section>

      <section className="section" aria-labelledby="plan">
        <h2 id="plan" className="heading-2">Plan it</h2>
        <div className="gso-card" style={{ maxWidth: "var(--reading-max)" }}>
          <p style={{ margin: 0 }}>
            Once your sponsor agrees, add GSBGEN 390 to that quarter in the{" "}
            <Link className="gso-link" href="/academics/planner">course planner</Link>. Keep the 4-unit cap in mind if
            you&apos;ve done independent study before.
          </p>
        </div>
      </section>

      <section className="section" aria-labelledby="sponsors">
        <h2 id="sponsors" className="heading-2">Find a sponsor</h2>
        <div className="stats">
          <div className="stat"><div className="stat__value">{data.sponsors.length}</div><div className="stat__label">Professors in {data.year}</div></div>
          {QUARTERS_390.map((q) => (
            <div key={q} className="stat"><div className="stat__value">{data.counts[q]}</div><div className="stat__label">{QUARTER_LABEL[q]}</div></div>
          ))}
        </div>
        <p className="small muted" style={{ margin: 0, maxWidth: "var(--reading-max)" }}>
          The registrar&apos;s list of professors open to sponsor each quarter, from ExploreCourses. Being listed
          doesn&apos;t mean a professor has room, so ask first.
        </p>
        <SponsorDirectory sponsors={data.sponsors} professorSlugs={professorSlugs} />
      </section>

      <section className="section" aria-labelledby="tips">
        <h2 id="tips" className="heading-2">Tips from students</h2>
        <ul className="list" style={{ maxWidth: "var(--reading-max)" }}>
          <li>Email possible sponsors early. Replies to these requests can take a while.</li>
          <li>Share a one-page overview or a first draft with your email. It makes the decision easier.</li>
          <li>Suggest a light rhythm, such as 3 check-ins over the quarter, and plan to drive the work yourself.</li>
          <li>Aiming the project at the field you want to work in is fine, as long as the work stays academic.</li>
        </ul>
      </section>
    </>
  );
}
