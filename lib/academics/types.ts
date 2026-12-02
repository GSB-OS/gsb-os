// Shapes of the JSON written by scripts/academics/build_app_data.py.

export type Category = "Core" | "Management Foundations" | "Elective";
export type Quarter = "Autumn" | "Winter" | "Spring" | "Summer";

export interface Ratings {
  content: number | null;
  teaching: number | null;
  learning: number | null;
}

export interface OfficialProperties {
  exam: string | null;
  final_exam: boolean | null;
  midterm: boolean | null;
  projects: string | null;
  group_project: boolean | null;
  format: string | null;
  grading_breakdown: string | null;
  participation_pct: number | null;
  attendance_mandatory: boolean;
  pass_fail: string | null;
  open_to: string | null;
  csi_certificate: boolean;
}

export interface CourseSummary {
  code: string;
  slug: string;
  title: string;
  subject: string;
  area: string | null;
  category: Category;
  group: string | null;
  level: string | null;
  units: number | null;
  offered_2026_27: Quarter[];
  instructors_2026_27: string[];
  rating: Ratings;
  eval_terms: number;
  comment_count: number;
  top_signals: string[];
  official: OfficialProperties | null;
  closed_round_best: number | null;
  fills_in_mba2_rounds: boolean;
  has_insights: boolean;
  has_syllabus: boolean;
  ai_policy: AiStance | null;
  syllabus_cold_calling: "yes" | "no" | "unclear" | null;
  /** Topic ids from lib/academics/topics.ts, for the catalog's Topics filter. */
  topics: string[];
}

export interface Evaluation {
  instructor: string;
  term: string;
  comments: number;
  content: number | null;
  teaching: number | null;
  learning: number | null;
  dist: Record<"content" | "teaching" | "learning", number[]>;
}

export interface Signal {
  id: string;
  label: string;
  mentions: number;
  negations: number;
  share: number;
}

export type AiStance = "allowed" | "limited" | "prohibited" | "unclear";
type YesNo = "yes" | "no" | "unclear";

export interface Syllabus {
  summary: string;
  grading: { component: string; weight_pct: number | null }[];
  final_exam: YesNo;
  midterm: YesNo;
  exam_notes: string;
  assignments: { name: string; group: boolean; weight_pct: number | null }[];
  group_work: YesNo;
  participation_pct: number | null;
  cold_calling: { status: YesNo; note: string };
  attendance_policy: string;
  ai_policy: { stance: AiStance; note: string };
  laptop_policy: string;
  reading_load: "light" | "moderate" | "heavy" | "unclear";
  prep_note: string;
  sessions: { label: string; topic: string }[];
  learning_goals: string[];
  _meta?: { model: string; term: string; instructors: string; pages: number; source: string; truncated: boolean };
}

export type PropertyStatus = "yes" | "no" | "mixed" | "unclear";

export interface Insights {
  summary: string;
  key_insights: string[];
  pros: string[];
  cons: string[];
  best_for: string;
  tips: string[];
  workload: { level: "light" | "moderate" | "heavy" | "unclear"; note: string };
  properties: { id: string; status: PropertyStatus; evidence: string }[];
  themes: { label: string; sentiment: "positive" | "negative" | "mixed"; prevalence: "most" | "many" | "some" | "few" }[];
  instructor_notes: { instructor: string; note: string }[];
  _meta?: { model: string; comments: number; terms: string[]; sample?: boolean };
}

export interface CourseDetail extends CourseSummary {
  description: string | null;
  grading_basis: string | null;
  evaluations: Evaluation[];
  signals: Signal[];
  respondent_background: Record<string, number>;
  career_relevance: Record<string, number>;
  rounds: { round: string; quarter: string; section: string; instructor: string; closed: string }[];
  sections_2026_27: {
    term: string; section: string; instructors: string; days: string; time: string;
    location: string; enrolled: string; capacity: string; status: string;
  }[];
  history: { year: string; quarter: string; section: string; instructors: string; rating: number | null }[];
  insights: Insights | null;
  syllabus: Syllabus | null;
}
