// The book: the story as told so far. After every action or world tick, tellNew() narrates the beats the chronicle
// recorded since the last call and appends the resulting chapters and paragraphs as pages. Saved with the game.
import { narrate } from './narrator.js';

export const MAX_PAGES = 150; // blocks kept (chapters + paragraphs); older pages fall off the front

export const newBook = () => ({ pages: [], told: 0 });

// `world` has `chronicle` and `book`. Returns the new blocks and how many new beats there were (a beat can be
// folded into a later summary, so new beats can produce no blocks).
export function tellNew(world, look) {
  const ch = world.chronicle;
  const fresh = ch.beats.filter((b) => b.seq > world.book.told);
  world.book.told = ch.seq;
  const blocks = fresh.flatMap((beat) => narrate(ch, beat, look));
  const pages = world.book.pages;
  pages.push(...blocks);
  if (pages.length > MAX_PAGES) pages.splice(0, pages.length - MAX_PAGES);
  return { blocks, beats: fresh.length };
}
