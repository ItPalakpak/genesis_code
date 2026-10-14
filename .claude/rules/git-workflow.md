# Git workflow

- Work on a feature branch (`feat/<short-name>`, `fix/<short-name>`), never directly on `main`.
- Commit after every working slice. Keep commits small and focused.
- Commit messages: imperative mood, subject under 72 chars, body explains why when not obvious.
  Format: `type: summary` where type is feat, fix, refactor, docs, test, chore.
- Before committing: run `git status` and `git diff`, make sure no secrets or unrelated files are staged.
- Never force-push, never rewrite shared history, never commit `.env` or build output.
- Ask before `git push`. Open a PR only when I ask.
