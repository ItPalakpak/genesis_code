// "The Story So Far": keeps the newest lines and scrolls to the bottom. Uses textContent, so any text is safe.
import { $ } from './dom.js';

const MAX_LINES = 40;

export function say(text) {
  if (!text) return;
  const box = $('log');
  const line = document.createElement('p');
  line.textContent = text;
  box.append(line);
  while (box.children.length > MAX_LINES) box.firstChild.remove();
  box.scrollTop = 1e9;
}
