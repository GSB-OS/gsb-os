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

We also plan to separate source text more clearly from instructions in the prompts (#61).
