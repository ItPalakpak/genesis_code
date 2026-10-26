// The underground view (U key / Underground button): the street above turns see-through so the subway shows, in 3D
// and on the 2D map. A view setting like Territory, kept only for this page visit.
let shown = false;

export const undergroundShown = () => shown;
export function toggleUnderground() {
  shown = !shown;
  return shown;
}
