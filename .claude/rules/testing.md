# Testing

- Every new feature or bug fix gets a test. For a bug, write the failing test first, then fix it.
- Test behavior, not implementation details. Cover the happy path, one edge case, and one failure case at minimum.
- Run the full relevant test suite before saying a task is done. Report the actual pass/fail output.
- Keep tests fast and independent. No reliance on test order, network, or real production data.
- If the project has no tests, propose a minimal setup (e.g. Vitest/Jest for JS, pytest for Python) and ask before adding it.
- Never delete or weaken a failing test to make the suite pass. Explain the failure instead.
