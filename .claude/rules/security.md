# Security

- Secrets live in environment variables or a secret manager, never in code, notes, or commits.
- Keep a `.env.example` with placeholder values; never read or print the real `.env`.
- Treat all user input as untrusted: validate, sanitize, and use parameterized queries (no string-built SQL).
- Hash passwords with a modern algorithm (bcrypt/argon2). Never invent your own crypto.
- Check authorization on the server for every protected action, not just in the UI.
- Do not add dependencies casually. Prefer well-maintained packages and mention what you are adding.
- Do not paste real personal data, tokens, or API keys into notes in this vault.
- If you spot a vulnerability while working, flag it clearly in your summary.
