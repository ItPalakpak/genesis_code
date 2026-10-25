---
type: decision
status: accepted
created: 2026-10-25
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0006 — G_Code: Draftline design system 1:1 and a game/ui/storage module split

## Context
Rex asked to redesign G_Code with "the same exact designs, even tokens" as the Draftline UI in
arsenic_rf_project, and to make the code "more professionally designed and engineered".
At that point all game state, rules, rendering and wiring lived in one hand-minified `main.js`
(~100 dense lines), styles used ad-hoc tokens (`--bg`, `--fg`, `--pn`…), and there was no linter or formatter.
Draftline already exists as code in `C:\Users\Acer\dev\ML Projects\arsenic_rf_project\assets\report.css`
and `assets/js/theme.js` (also used for BRAD, see [[0001-brad-draftline-design-system]]).

## Options considered
1. Keep the current look and only swap the colours to Draftline values — small change, but not "the same exact design"
   (no fonts, grid paper, ink rules, strip layout or theme panel). Rejected.
2. Copy Draftline 1:1 from arsenic_rf_project (tokens, fonts, kit classes, theme panel) and rebuild the page on it. Chosen.
3. Order: redesign first vs restructure first. Restructure first was chosen, because the redesign rewrites the same
   files; splitting them first keeps each step small and lets tests prove the split changed nothing.

## Decision
- **Restructure (R1):** `src/game/` (world, state, sim, actions, save, custom: no DOM, unit-tested),
  `src/ui/` (canvas, panels, input, controls, add dialog, log, theme), `src/storage/persist.js`, small `main.js`.
  Dependency direction `main → ui/storage → game`. ESLint 10 + Prettier 3 (approved by Rex) keep it consistent.
- **Design (R2–R3):** `src/styles/tokens.css` and `src/styles/draftline-kit.css` are verbatim copies of report.css
  lines (excluded from Prettier, re-copy instead of editing). Theme panel ported from theme.js with 8 palettes × Auto/Light/Dark,
  saved as `g_code-palette` / `g_code-mode`, applied before first paint. G_Code-specific layout lives in `src/style.css`.
- Arsenic's inline `style="--p…"` palette previews became CSS rules (`theme-swatches.css`) to keep the vault's
  zero-inline-styles rule. Map tiles and sprites keep their game colours; canvas labels and selection follow the theme.

## Consequences
- Easier: one token source; any Draftline palette change is a re-copy. Game rules are testable (73 → 75 tests) and the
  UI can change without touching them. Lint/format catch style drift.
- Proof the split changed nothing: old and new builds produced identical logs, panels, tooltips and map pixels for the
  same scripted session and seeded random numbers. The split also exposed a latent save bug (NPC arrival cleared `tx`
  but not `ty`), fixed separately with tests first.
- Harder: Prettier rewrote most lines of world/save/custom, so `git log --follow` stops at the restructure commit.
  Fonts come from Google Fonts, so offline the fallback stacks show.
- Revisit: stacked characters on one tile overlap their labels; map tiles are not themed (by choice — ask Rex if wanted);
  not yet checked on a real phone (only a 375px frame).
- Commits: `c9e6520` (R1), `c5a81e1` (save fix), `9ed932c` (R2), `dc5707f` (R3) on `feat/g-code`.
