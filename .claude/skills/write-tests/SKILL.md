---
name: write-tests
description: Write tests for existing code or a new feature. Use when I ask to add tests, improve coverage, or after code is written without tests.
argument-hint: [file or function]
---

Write tests for: $ARGUMENTS

1. Detect the project's test framework and conventions (look at existing tests, `package.json`, `pytest.ini`, etc.). Match them. If there is no test setup, propose a minimal one and ask before adding it.
2. Read the target code and list its behaviors: normal inputs, edge cases (empty, null, boundary values), and failure paths.
3. Write focused tests, one behavior per test, with clear names that read like sentences.
4. Mock only external boundaries (network, time, filesystem, database) — not the code under test.
5. Run the tests. Confirm they pass. Then break the code on purpose (or reason about it) to confirm at least one test would catch a real regression.
6. Report: tests added, the command to run them, the result, and any behavior you found that looks like a bug (do not silently fix it).
