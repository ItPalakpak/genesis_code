// "The Story So Far" as a book: chapter headings and paragraphs from the narrator, plus small notes for system
// messages (refusals, saving, imports). Everything is set with textContent, so any text is safe.
import { roman } from '../game/narrator.js';
import { MAX_PAGES } from '../game/book.js';
import { $ } from './dom.js';

const MAX_NODES = MAX_PAGES + 30; // pages plus a few notes
const NEAR_BOTTOM = 48; // px: only follow new text if the reader is already at the end

function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const nodes = new WeakMap(); // page block -> its element
function blockNode(block) {
  const node = makeNode(block);
  nodes.set(block, node);
  return node;
}
function makeNode(block) {
  if (block.type === 'chapter') {
    const head = el('header', 'book__chapter');
    head.append(el('span', 'k', 'Chapter ' + roman(block.number)), el('h3', 'book__title', block.title));
    return head;
  }
  return el('p', 'book__p', block.text);
}

function append(added) {
  if (!added.length) return;
  const box = $('log');
  const following = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_BOTTOM;
  box.append(...added);
  while (box.children.length > MAX_NODES) box.firstChild.remove();
  if (following) box.scrollTop = box.scrollHeight;
}

export const showBlocks = (blocks) => append(blocks.map(blockNode));

// Replaces the whole log with the saved book (on load or import).
export function renderBook(pages) {
  const box = $('log');
  box.replaceChildren(...pages.map(blockNode));
  box.scrollTop = box.scrollHeight;
}

// Scrolls to a page block and marks it for a moment. False when it is no longer on the page.
const FOUND_MS = 2500;
export function revealBlock(block) {
  const node = nodes.get(block);
  if (!node?.isConnected) return false;
  node.scrollIntoView({ block: 'center' });
  node.classList.add('book__found');
  setTimeout(() => node.classList.remove('book__found'), FOUND_MS);
  return true;
}

// A system note, not part of the story.
export function say(text) {
  if (text) append([el('p', 'book__note', text)]);
}
