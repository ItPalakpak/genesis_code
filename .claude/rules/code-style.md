# Code style

- Match the conventions already in the project before introducing your own. Read neighboring files first.
- Prefer simple, readable code over clever code. A junior should be able to follow it.
- Small functions with one job. Name things for what they do, not how.
- No dead code, no commented-out blocks, no leftover debug prints.
- Comments explain *why*, not *what*. Update or remove comments when code changes.
- Handle errors explicitly. No empty `catch` blocks. Fail loudly with a useful message.
- Validate input at boundaries (API handlers, form submits, CLI args).
- Keep changes minimal: touch only what the task needs. Mention any unrelated problem you notice instead of fixing it silently.
- Use the project's formatter and linter. If none exists, suggest one rather than inventing style.
