// Rules for player-made characters. The "Add character" form and save loading both use checkCustom,
// so a hand-edited save can't hold anything the form would refuse.
import { TIERS } from './world.js';
export const MAX_CUSTOM = 6,
  NAME_MAX = 24,
  STATS = ['pow', 'spd', 'dur', 'int', 'cha'];
const fail = (m) => {
  throw new Error(m);
};
const int = (v, lo, hi, what) =>
  Number.isInteger(v) && v >= lo && v <= hi ? v : fail(`${what} must be a whole number from ${lo} to ${hi}.`);

// For any text that goes into innerHTML. Custom names are the first user-typed text that reaches the page.
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );

// Fixed dossier text for player-made characters; only numbers, name, colour and faction are ever saved.
export const decorate = (c, home) =>
  Object.assign(c, {
    custom: 1,
    hurt: 0,
    trait: 'Self-made',
    goal: 'Written into the story by your hand',
    home,
  });

export function checkCustom(c) {
  if (!c || typeof c != 'object' || Array.isArray(c)) fail('Character data is missing.');
  const name = typeof c.name == 'string' ? c.name.trim() : '';
  if (!name || name.length > NAME_MAX) fail(`Name must be 1 to ${NAME_MAX} characters.`);
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(name)) fail('Name cannot contain control characters.');
  if (typeof c.col != 'string' || !/^#[0-9a-f]{6}$/i.test(c.col)) fail('Colour must look like #a1b2c3.');
  const st = c.st && typeof c.st == 'object' ? c.st : {};
  return {
    name,
    col: c.col.toLowerCase(),
    f: int(c.f, -1, 2, 'Faction'),
    t: int(c.t, 0, TIERS.length - 1, 'Tier'),
    st: Object.fromEntries(STATS.map((k) => [k, int(st[k], 1, 99, 'Stat ' + k)])),
  };
}
