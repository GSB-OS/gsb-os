// Topics for the course catalog's "Topics" filter: what a course is about,
// worked out from its subject, title and description. A course can be in
// several topics, or none. No imports, so client and server code and
// `node --test` can all use it.
//
// Titles and subjects decide most topics. A description counts only when it
// names a narrow topic at least twice, so a passing mention ("students meet
// founders and private equity investors") doesn't put a course in it.

export const TOPICS = [
  { id: "entrepreneurship", label: "Entrepreneurship", subjects: [],
    title: /\b(entrepreneur\w*|ecopreneur\w*|start-?ups?|ventures?|founders?|new business|small business|family business)\b/i,
    description: /\b(entrepreneur\w*|start-?ups?)\b/gi },
  { id: "finance", label: "Finance and Investing", subjects: ["FINANCE"],
    title: /\b(financ\w*|invest\w*|capital|valuation|assets?|banking|portfolio|hedge|trading|credit|restructuring|wealth|money|payments?|mortgage|fintech)\b/i },
  { id: "private-equity", label: "Private Equity", subjects: [],
    title: /\b(private equity|buyouts?|lbos?|through acquisition|search funds?)\b/i,
    description: /\b(private equity|buyouts?|search funds?)\b/gi },
  { id: "venture-capital", label: "Venture Capital", subjects: [],
    title: /\b(venture capital\w*|angel|vc)\b/i,
    description: /\b(venture capital\w*|angel investors?)\b/gi },
  { id: "marketing", label: "Marketing", subjects: ["MKTG"],
    title: /\b(marketing|brands?|consumers?|customers?|pricing|advertis\w*|creator economy)\b/i },
  { id: "communication", label: "Communication", subjects: [],
    title: /\b(communicat(e|ion|ing|ors?)|speaking|speech|writing|presentations?|storytelling|persuasi\w*|rhetoric|conversations?|voice)\b/i },
  { id: "soft-skills", label: "Soft Skills", subjects: [],
    title: /\b(interpersonal|negotiat\w*|conversations?|influence|coaching|feedback|relationships?|empathy|emotional|savvy|showing up|trust|interpersonal skills|self-coaching|well-?being|mindset|happiness|remarkable life|sustained excellence|dynamics)\b/i,
  },
  { id: "leadership", label: "Leadership and People", subjects: ["OB", "HRMGT"],
    title: /\b(lead\w*|teams?|managing (people|diverse)|power|talent|culture|ethic\w*|diverse|values|dilemmas|decision\w*|change)\b/i },
  { id: "strategy", label: "Strategy", subjects: ["STRAMGT"],
    title: /\b(strateg\w*|competitive|general management)\b/i },
  { id: "tech", label: "Data, Technology and AI", subjects: [],
    title: /\b(data|analytics|artificial intelligence|ai|machine learning|technolog\w*|digital|platforms?|software|algorithm\w*|tech|products?|blockchain|crypto\w*|fintech|optimization|simulation|modeling|marketplaces?)\b/i },
  { id: "operations", label: "Operations", subjects: [],
    title: /\b(operations?|supply chains?|logistics|manufactur\w*|execution)\b/i },
  { id: "climate", label: "Climate and Energy", subjects: [],
    title: /\b(climate|sustainab\w*|energy|environmental|carbon|clean|decarboni\w*|ecopreneur\w*|triple bottom line)\b/i,
    description: /\b(climate|decarboni\w*|carbon|clean energy|renewable)\b/gi },
  { id: "impact", label: "Social Impact and Policy", subjects: ["POLECON"],
    title: /\b(social|nonprofit\w*|philanthrop\w*|impact|public policy|government|politic\w*|policy|education|poverty|democracy|altruism)\b/i },
  { id: "health", label: "Healthcare", subjects: [],
    title: /\b(health\w*|medic\w*|biotech\w*|biodesign|pharma\w*|life sciences?)\b/i,
    description: /\b(health ?care|biotech\w*|pharmaceutical\w*|medical devices?)\b/gi },
  { id: "global", label: "Global Business", subjects: [],
    title: /\b(global|international|emerging markets?|china|india|africa|latin america|europe|asia|tsinghua)\b/i },
  { id: "accounting", label: "Accounting", subjects: ["ACCT"],
    title: /\b(accounting|financial statements?|financial reporting|tax\w*)\b/i },
  { id: "experiential", label: "Experiential", subjects: ["ALP"],
    title: /\b(labs?|studio|practicum|immersion|trip|field|hands-on|garage|action learning|workshop|clinic|biodesign|design for)\b/i,
    description: /\b(hands-on|experiential|client projects?|field work|fieldwork|real-world projects?|immersion)\b/gi },
  { id: "economics", label: "Economics", subjects: ["MGTECON"],
    title: /\b(econom\w*|econometric\w*|microeconomic\w*)\b/i },
] as const satisfies readonly {
  id: string; label: string; subjects: readonly string[]; title: RegExp; description?: RegExp;
}[];

export type TopicId = (typeof TOPICS)[number]["id"];

export const TOPIC_LABEL = Object.fromEntries(TOPICS.map((t) => [t.id, t.label])) as Record<TopicId, string>;

export function isTopicId(s: unknown): s is TopicId {
  return typeof s === "string" && TOPICS.some((t) => t.id === s);
}

/** The topics a course belongs to, in TOPICS order. */
export function courseTopics(c: { subject: string; title: string; description?: string | null }): TopicId[] {
  return TOPICS.filter((t) => {
    if ((t.subjects as readonly string[]).includes(c.subject)) return true;
    if (t.title.test(c.title)) return true;
    const d = "description" in t ? t.description : undefined;
    return !!(d && c.description && (c.description.match(d)?.length ?? 0) >= 2);
  }).map((t) => t.id);
}
