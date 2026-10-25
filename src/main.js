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
import { bindAddDialog, isAddDialogOpen } from './ui/addDialog.js';
import { bindThemePanel } from './ui/theme.js';
import { render } from './ui/panels.js';
import { say } from './ui/log.js';
import { $ } from './ui/dom.js';

const TICK_MS = 450; // world step
const RENDER_MS = 700; // side panel refresh (relations and tiers change between clicks)
const AUTOSAVE_MS = 5000;

bindInput({ isTyping: isAddDialogOpen });
bindThemePanel();
bindControls();
bindAddDialog({ onAdded: saveNow });

boot();
setInterval(() => tick(tempo()).forEach(say), TICK_MS);
startDrawing($('c'));
setInterval(render, RENDER_MS);
setInterval(saveNow, AUTOSAVE_MS);
addEventListener('pagehide', saveNow);
