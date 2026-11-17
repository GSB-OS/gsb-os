# AI Evaluations

We use Claude to summarize student comments (186 courses) and extract information from syllabi (156 courses).

We evaluate outputs using schema checks, Registrar comparisons, copying checks, a golden set of 12 courses, and an LLM judge.

Our initial results were:
- Schema validity: 100%.
- Registrar agreement: 97% for final exams and midterms, 91% for group work in syllabi, and 100% for insights.
- Golden set: 98% for syllabi and 96% for comment properties.
- LLM judge: 93% supported claims for insights and 97% for syllabi, with zero contradictions.

We found errors involving presentations classified as midterms, discussion groups classified as group work, and minority opinions presented as majority views.

These mistakes matter because students use this information to make academic decisions.

Our golden set includes challenging cases from real course data, but its labels were initially AI-generated. We still need to verify them manually.

Our goal is 100% accuracy for exam facts and zero contradicted claims. Uncertain information should be flagged rather than presented as fact.

We made prompt changes, but stopped the tuning run before completing the new evaluations. We therefore do not yet have final before-and-after results or variance across three judge runs.
