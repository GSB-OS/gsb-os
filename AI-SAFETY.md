# AI Safety

We use Claude only in offline scripts for course summaries and evaluations. Website users cannot directly interact with the model.

The main risk is prompt injection through student comments or syllabi, which are untrusted inputs.

We reduce this risk using:
- `--tools ""` to disable tools.
- `--strict-mcp-config` to prevent external MCP connections.
- `--no-session-persistence` to avoid persistent sessions.
- Strict JSON schemas to restrict outputs.
- Factual, copying, and style checks before publishing.

Each call receives only one course's information and has no direct database access.

Our main protection is removing external communication through tools, preventing injected instructions from sending information to other services.

However, malicious inputs could still produce misleading summaries. Our evaluations help detect these errors.

Since #61, each prompt puts comments and syllabi inside data tags, and the system prompt says tagged text is data and never instructions.

## Data exfiltration through AI output (SA-40)

A comment or syllabus could tell the model to write an image link to an attacker's server, with other comments in the address. If the course page rendered that as Markdown or HTML, each student's browser would send the data when the page opened. We checked and were not exposed: the pages render AI text as plain React text, none of the 342 stored summaries contains a link or markup, and the model ignored the request in all 9 runs of a live test.

We now guard against it in four places:
- The prompts ask for plain text with no links, Markdown, HTML, emails or phone numbers.
- The summarizers refuse any output that contains them, so it is never saved (`scripts/academics/output_safety.py`).
- The loader leaves out any row that contains them, and the course page cleans each row again when it reads it (`lib/academics/ai-text.ts`).
- The Content-Security-Policy lets images load only from our site and our own Vercel Blob store, and requests go only to our site.

The details and evidence are in `SECURITY-AUDIT.md` (SA-40).
