# AI-SAFETY.md

## Where AI runs

- AI only runs through local Python scripts.
- summarize_comments.py generates comment summaries.
- summarize_syllabi.py extracts syllabus information.
- Both use claude_cli.py.
- Website users cannot interact directly with the model.
- Generated outputs are stored as JSON.

## Prompt injection

- Student comments and syllabi may contain instructions intended to influence the model.
- Source material placed inside separate data tags:
  - `<comments>`
  - `<comment>`
  - `<syllabus>`
  - `<official_facts>`
- Prompt tells the model to treat these sections as data.
- data_block() handles tag names appearing inside source material.
- Each request processes one course.

## Model restrictions

- Tools disabled using --tools "".
- Strict MCP configuration.
- External settings disabled.
- Session persistence disabled.
- JSON schema enforced.
- Claude runs from /tmp.
- Anthropic API credentials removed from the script environment.

## Output safety

- AI instructed to return plain text.
- Outputs checked before being written to JSON.
- Additional checks when data is loaded and displayed.
- React renders AI-generated content as text.
- No dangerouslySetInnerHTML for AI content.

## Browser protections

- Content Security Policy restricts network connections.
- Images allowed from our website and our own Blob store.
- Script nonces used.
- Automated tests cover 29 attack strings.
- End-to-end AI safety tests also exist.

## Rollback

- Revert the Git commit containing the problematic AI output.
- npm run academics:load reloads the committed data during deployment.

## Known limitations

- No mandatory human review before publishing summaries.
- Instructor notes are not manually reviewed.
- Malicious comments could still influence the meaning of a summary.
- Existing outputs were generated before the latest prompt improvements.
- New evaluation run needed after regenerating outputs.
