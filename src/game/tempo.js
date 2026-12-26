// The world's tempo from the keyboard: 0–3 set it (0 = paused), Esc pauses and Esc again carries on as before.
export const MAX_TEMPO = 3;

// The tempo after pressing `key` at `tempo`, or null when the key is not a tempo key. `resume` is the last running
// tempo (never 0), which Esc goes back to.
export function tempoAfterKey(key, tempo, resume) {
  if (key === 'Escape') return tempo > 0 ? 0 : resume;
  const wanted = /^\d$/.test(key) ? Number(key) : NaN;
  return wanted <= MAX_TEMPO ? wanted : null;
}
