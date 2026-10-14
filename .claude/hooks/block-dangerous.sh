#!/bin/bash
# PreToolUse hook: hard-blocks destructive shell commands regardless of what Claude decides.
# Requires jq. Install: macOS `brew install jq`, Ubuntu `sudo apt install jq`, Windows (winget) `winget install jqlang.jq`.
COMMAND=$(jq -r '.tool_input.command')

if echo "$COMMAND" | grep -Eq 'rm -rf|git push (-f|--force)|git reset --hard|DROP TABLE|DROP DATABASE|TRUNCATE |mkfs|dd if='; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "Destructive command blocked by vault safety hook. Ask the user to run it manually if truly needed."
    }
  }'
else
  exit 0
fi
