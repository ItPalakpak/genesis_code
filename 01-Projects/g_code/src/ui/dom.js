export const $ = (id) => document.getElementById(id);

// True while the player is typing (a dialog is open or a text field has focus), so game keys must not fire.
export const isTyping = () => {
  if (document.querySelector('dialog[open]')) return true;
  const el = document.activeElement;
  return Boolean(
    el &&
    (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'range')),
  );
};
