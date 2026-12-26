// Connects the game to the book: after anything happens, narrate the new beats; if nothing was recorded, the action's
// own line was a refusal or a system message, so it is shown as a small note instead.
import { state, hero, tell } from '../game/state.js';
import { tellNew } from '../game/book.js';
import { makeLook } from '../game/storyLook.js';
import { showBlocks, renderBook, revealBlock, say } from './log.js';

const look = makeLook(state, hero);

export function report(line) {
  const { blocks, beats } = tellNew(state, look);
  showBlocks(blocks);
  if (!beats && line) say(line);
}

// Chapter I: used for a new world, and for older saves that have no story yet.
export function beginStory() {
  tell('begin', hero, null, { layer: state.view.L });
  report(null);
}

export const showWholeBook = () => renderBook(state.book.pages);

// Shows a page found by search; old pages may have scrolled off behind notes, so the book is laid out again if so.
export function showPage(block) {
  if (revealBlock(block)) return;
  showWholeBook();
  revealBlock(block);
}
