// The Draftline colours that labels, markers and outlines on the 2D map take; map tiles keep their game colours.
export const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };

export function refreshThemeColours() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
}
