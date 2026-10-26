---
type: decision
status: accepted
created: 2026-10-26
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0008 — G_Code: the realm fills the window; controls float over it

## Context
Rex asked to restructure the whole UI so the page shows the full 3D view of the realms, with the inputs, settings,
action buttons and the story in a sidebar or another suitable component, always visible, possibly floating over the
realm view. Until then the page was a framed sheet (ADR [[0006-g-code-draftline-redesign-and-module-split]]): a fixed
640×416 map box with controls under it and a side column of stacked blocks you had to scroll.

## Options considered
1. **Fixed sidebar beside the map** — simple, but the map is no longer full-window. Rejected: not what was asked.
2. **Full-window map with floating panels (HUD)** — the realm fills the window; panels float over it, scroll inside
   and fold to a header. Chosen.
3. **One floating panel per old block (dossier, actions, realm, world)** — too many boxes over the view. Rejected for
   one side panel with tabs.

## Decision
- The map canvases sit in a fixed full-window stage. 3D fills it (the camera follows the canvas size); the 2D map keeps
  its 640:416 shape and fills one side, with crisp pixels. The page never scrolls.
- Floating Draftline panels: the top bar (brand, Layer, Realm, path, Search, Theme), the story on the left, a side panel
  on the right with tabs **Character** (dossier and actions together, since actions act on the dossier's character),
  **Realm** and **World**, and a full-width control bar along the bottom with the hover hint above it.
- `ui/hud.js` runs the tabs and folding and sets `--hud-top` / `--hud-bottom`, so the side panels always fit between
  the top bar and the control bar. Tab and folds are remembered per browser.
- Phones (≤ 760px): the side panel is a bottom sheet on the control bar, with a Story tab; the 2D map sits under the top bar.
- The page opens in 3D; choosing 2D (`V`) is remembered per browser.
- Every element id stayed the same, so no game or wiring code changed for the layout.

## Consequences
- Easier: the realm is the page; nothing needs scrolling to reach a control.
- Harder: panels cover part of the view; folding them, and their 90% paper backgrounds, keep the realm visible.
- Harder: a full-window 3D view draws far more pixels than the old 640×416 box. Measured 2026-10-26 (dev server,
  1920×1080 drawing buffer = 1536×864 at 125%): Planet to Multiverse 143–144 fps (the screen's limit), p95 7.4–7.8 ms;
  Street 134 fps, p95 9.0 ms; worst case, a street fully zoomed out with its horizon, 130 fps, p95 10.2 ms, worst frame
  24 ms. A pixel-ratio cap of 1 (36% fewer pixels) only gave 137 fps / p95 8.9 ms there, so the street's cost is its
  block count, not pixels. No cap: it would soften the picture on high-DPI screens for almost no gain.
- The Three.js chunk now loads on page open (3D first), not only after the first `V`.
- Revisit: touch use of the bottom sheet on a real phone (UNVERIFIED).
