# Vibe Vault: Obsidian + Claude Code starter kit

An Obsidian vault that doubles as Claude Code's home base. Obsidian is where you think and keep notes. Claude Code reads and writes the same Markdown files, follows your rules, and uses your skills.

## What is in the kit

```
vibe-vault/
├── CLAUDE.md                  # operating manual Claude reads every session
├── .gitignore
├── .claude/
│   ├── settings.json          # permissions (allow/ask/deny) + safety hook
│   ├── hooks/block-dangerous.sh
│   ├── rules/                 # code-style, git-workflow, security, testing
│   └── skills/                # 11 slash-command workflows (see below)
├── 00-Inbox/                  # raw captures
├── 01-Projects/_template/     # PROJECT.md, PRD.md, TASKS.md
├── 02-Memory/                 # about-me, preferences, tech-stack, lessons-learned, decisions/
├── 03-Prompts/prompt-library.md
├── 04-Daily/                  # daily notes + session logs
├── 05-Templates/              # daily-note.md, idea.md
└── 06-Archive/
```

## Setup (about 20 minutes)

### 1. Install the tools
- **Obsidian:** download from https://obsidian.md
- **Claude Code** (pick one):
  - macOS / Linux / WSL: `curl -fsSL https://claude.ai/install.sh | bash`
  - Windows PowerShell: `irm https://claude.ai/install.ps1 | iex`
  - Windows CMD: `curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd`
  - Homebrew: `brew install --cask claude-code` / WinGet: `winget install Anthropic.ClaudeCode`
- Open a **new** terminal and check: `claude --version`, then `claude doctor`.
- **Git** (https://git-scm.com). On native Windows, Git for Windows is optional but recommended.
- **jq** (only for the safety hook): `brew install jq` / `sudo apt install jq` / `winget install jqlang.jq`.

### 2. Sign in
Claude Code needs a **Pro, Max, Team, Enterprise or Console (API credits) account**. The free claude.ai plan does not include it. Run `claude` once and follow the browser login.

### 3. Put the vault in place
1. Unzip this kit somewhere that is **not** inside cloud-synced folders that fight git (e.g. `~/Documents/vibe-vault`).
2. In Obsidian: *Open folder as vault* → choose `vibe-vault`.
3. Initialize git and make the first backup commit:
   ```bash
   cd path/to/vibe-vault
   git init
   git add -A
   git commit -m "chore: initial vault"
   ```
   Claude can edit files, so git is your undo button. Commit often.
4. Mac/Linux only: `chmod +x .claude/hooks/block-dangerous.sh`

### 4. Personalize the memory (5 minutes, the most valuable step)
Edit these three files. Claude loads them into every session through `CLAUDE.md`:
- `02-Memory/about-me.md`: who you are, experience level, goals
- `02-Memory/preferences.md`: how you want Claude to communicate and work
- `02-Memory/tech-stack.md`: your OS, shell, runtime versions, default stack

### 5. Start Claude Code in the vault
```bash
cd path/to/vibe-vault
claude
```
Run `/status` to confirm settings loaded, and `/memory` to see which CLAUDE.md files are active. Type `/` to see your skills.

### 6. Optional: run it from inside Obsidian
Install a community terminal plugin (Settings → Community plugins → Browse → search "terminal") so Claude Code runs in a pane next to your notes. Also useful: **Templates** (core plugin, point it at `05-Templates/`), **Daily notes** (core plugin, folder `04-Daily`), and **Dataview** if you like dashboards.

## The skills (slash commands)

| Command | Use it when | Runs on its own? |
|---|---|---|
| `/new-project name` | Starting an app idea | You trigger it |
| `/plan-feature ...` | Before any non-trivial change | Claude can load it |
| `/build-feature ...` | After the plan is approved | Claude can load it |
| `/debug error` | Something is broken | Claude can load it |
| `/code-review` | Before merging or committing | Claude can load it |
| `/write-tests file` | Adding test coverage | Claude can load it |
| `/commit` | A slice is done and green | You trigger it |
| `/session-log` | Ending a session | You trigger it |
| `/capture-decision title` | You chose between approaches | Claude can load it |
| `/process-inbox` | Sorting `00-Inbox/` | You trigger it |
| `/daily-note` | Starting your day | You trigger it |

Skills marked "You trigger it" have `disable-model-invocation: true`, so they only run when you type them. Each skill is just a `SKILL.md` file in `.claude/skills/<name>/`. Open one and edit it; that is how you tune your workflow.

## The daily loop

1. `/daily-note` → pick today's priority.
2. `/plan-feature "..."` → read the plan, approve or adjust.
3. `/build-feature` → Claude builds in slices, running tests as it goes.
4. `/code-review`, then `/commit`.
5. `/session-log` → next session starts exactly where this one stopped.

Between sessions, drop stray ideas into `00-Inbox/` from Obsidian (phone included) and run `/process-inbox` weekly.

## How the "memory" works

- **Static memory:** `CLAUDE.md` plus the three `@`-imported files in `02-Memory/`. You write these.
- **Growing memory:** `lessons-learned.md` (one line per lesson) and `decisions/` (ADRs). Claude appends via skills. Prune them every few weeks; keep them short or they dilute the important instructions.
- **Session memory:** daily notes and `TASKS.md`. `/session-log` writes the handoff so a fresh session can resume.
- Claude Code also has its own *auto memory*, where it saves notes it learns from your corrections. Check what it saved with `/memory`.
- Keep `CLAUDE.md` under about 200 lines. Move details into `.claude/rules/` files.

## Safety setup (already configured)

- `settings.json` pre-approves safe commands (git status/diff/commit, lint, test, build), **asks** before `git push` and installs, and **denies** reading `.env*`, `rm -rf`, force-push and hard resets.
- `block-dangerous.sh` is a hook that hard-blocks destructive commands even if a permission rule would allow them. If you cannot run bash hooks (native Windows without Git Bash), delete the `hooks` block from `settings.json`; the `deny` rules still protect you. On Windows, running Claude Code inside WSL avoids the issue.
- Adjust the `allow` list to your stack (e.g. add `Bash(pytest *)` or `Bash(php artisan test)`).
- Put personal-only overrides in `.claude/settings.local.json` (git-ignored).

## Customizing

- **New skill:** make `.claude/skills/my-skill/SKILL.md` with `name`, `description`, and instructions. Put the trigger phrases in `description`.
- **Global skills for every project:** put them in `~/.claude/skills/` instead.
- **Per-project rules:** add files to `.claude/rules/`.
- **Personal notes for Claude that are not committed:** `CLAUDE.local.md` in the vault root.
- Ask Claude to improve the setup itself: paste the "Improve my setup" prompt from `03-Prompts/prompt-library.md` after a few weeks of use.

## Troubleshooting

- `claude: command not found` → open a new terminal; if it persists see https://code.claude.com/docs/en/troubleshoot-install
- Skills not showing → check the folder is `.claude/skills/<name>/SKILL.md` (exact filename) and the frontmatter starts on line 1; restart `claude`.
- Settings ignored → the JSON must be strict (no comments, no trailing commas). Run `claude doctor`.
- Claude ignores a rule → it is probably buried. Shorten `CLAUDE.md`, make the rule specific, and for must-never-happen rules use a deny rule or hook instead of prose.

Official docs: https://code.claude.com/docs
