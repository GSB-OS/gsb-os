# AI Evaluations

We use Claude to summarize student comments (186 courses) and extract information from syllabi (156 courses).

We evaluate outputs using schema checks, Registrar comparisons, copying checks, a golden set of 12 courses, and an LLM judge.

Our initial results were:
- Schema validity: 100%.
- Registrar agreement: 97% for final exams and midterms, 91% for group work in syllabi, and 100% for insights.
- Golden set: 98% for syllabi and 96% for comment properties.
- LLM judge: 93% supported claims for insights and 97% for syllabi, with zero contradictions.

We found errors involving presentations classified as midterms, discussion groups classified as group work, and opinions from a few students presented as majority views.

These mistakes matter because students rely on this information to choose courses and plan their workload.

Our golden set includes tricky cases from real course data, such as unusual grading structures and uncertain exam requirements. Its labels were initially AI-generated, so we still need to verify them manually.

Our goal is 100% accuracy for exam facts and zero contradicted claims. Until then, we should flag uncertain facts rather than present them as certain.

We are updating the prompts and rerunning the evaluations. We will compare before-and-after results, including variance across three judge runs.
