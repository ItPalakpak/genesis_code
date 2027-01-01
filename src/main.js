// Entry point: wires the UI to the game and starts the loops.
import './styles/tokens.css';
import './styles/draftline-kit.css';
import './styles/theme-swatches.css';
import './style.css';
import { tick } from './game/sim.js';
import { boot, saveNow } from './storage/persist.js';
import { startDrawing } from './ui/canvas.js';
import { bindInput } from './ui/input.js';
import { bindControls, tempo } from './ui/controls.js';
import { bindAddDialog } from './ui/addDialog.js';
import { bindMeDialog } from './ui/meDialog.js';
import { bindRealmPanel, renderRealmPanel } from './ui/realmPanel.js';
import { bindThemePanel } from './ui/theme.js';
import { bindArtStyle } from './ui/artStyle.js';
import { bindSearch } from './ui/search.js';
import { bindView3D } from './ui/view3d.js';
import { bindHud } from './ui/hud.js';
import { render, onRender } from './ui/panels.js';
import { renderLore } from './ui/lore.js';
import { report } from './ui/story.js';
import { $, isTyping } from './ui/dom.js';
import { TICK_MS, markTick } from './ui/clock.js';

const RENDER_MS = 700; // side panel refresh (relations and tiers change between clicks)
const AUTOSAVE_MS = 5000;

bindHud();
bindInput({ isTyping }); // game keys pause while a dialog is open or a text field has focus
bindThemePanel();
bindArtStyle();
bindSearch();
bindControls();
bindView3D();
bindAddDialog({ onAdded: saveNow });
bindMeDialog({ onSaved: saveNow });
bindRealmPanel({ onChange: saveNow });
onRender(renderRealmPanel);

boot();
renderLore();
setInterval(() => {
  tick(tempo());
  markTick();
  report(null); // the narrator tells whatever the world step recorded
}, TICK_MS);
startDrawing($('c'));
setInterval(render, RENDER_MS);
setInterval(saveNow, AUTOSAVE_MS);
addEventListener('pagehide', saveNow);
