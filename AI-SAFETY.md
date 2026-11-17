# AI Safety

We only use Claude in offline scripts to summarize comments, extract syllabus information, and evaluate outputs. Website users cannot directly call the model.

Our main risk is prompt injection through student comments or syllabi, which are untrusted inputs.

We reduce this risk using:
- `--tools ""` to disable tools.
- `--strict-mcp-config` to prevent external MCP connections.
- `--no-session-persistence` to avoid persistent sessions.
- Strict JSON schemas to restrict outputs.
- Factual, copying, and style checks before publishing.

Each call receives only one course's information and has no direct database access.

We focus on removing external communication, since this prevents injected instructions from causing the model to send information to other services through tools.

However, malicious inputs could still influence summaries and mislead students. Our evaluations help detect these errors.

We also plan to clearly separate source text from instructions in the prompts (issue #61).
