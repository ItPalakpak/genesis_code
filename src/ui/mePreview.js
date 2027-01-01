// The character maker's flat picture, until the 3D one (three/avatarPreview.js) can be drawn: the look from the front,
// drawn from the block figure (game/figure.js FIGURE_PARTS and game/avatar.js's outfit and hair pieces), back pieces first.
import { FIGURE_PARTS, FIGURE_HEIGHT } from '../game/figure.js';
import { OUTFIT_PARTS, HAIR_PARTS, baseHair, lookColours, bodyScale } from '../game/avatar.js';

// The shared hairstyles differ only from behind in the block figure, so the picture shows their outline.
const HAIR_OUTLINE = {
  bob: [{ size: [0.5, 0.34, 0.1], at: [0, 1.22, -0.18] }],
  ponytail: [{ size: [0.12, 0.34, 0.1], at: [0.22, 1.2, -0.2] }],
};

export function drawLook(canvas, look) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  const colours = lookColours(look);
  const [sx, sy] = bodyScale(look);
  const unit = (h * 0.86) / (FIGURE_HEIGHT * 1.12); // pixels per figure unit, the tallest look fitting
  const feet = h * 0.95;
  const hair = baseHair(look.hairstyle);
  const parts = [
    ...FIGURE_PARTS.filter((p) => p.role !== 'hair' || hair),
    ...(HAIR_OUTLINE[hair] ?? []).map((p) => ({ ...p, role: 'hair' })),
    ...(HAIR_PARTS[look.hairstyle] ?? []).map((p) => ({ ...p, role: 'hair' })),
    ...(OUTFIT_PARTS[look.outfit] ?? []),
  ].sort((a, b) => a.at[2] - b.at[2]); // back to front
  for (const {
    size: [pw, ph],
    at: [x, y],
    role,
    spike,
  } of parts) {
    const [cx, cy] = [w / 2 + x * sx * unit, feet - y * sy * unit];
    const [rw, rh] = [pw * sx * unit, ph * sy * unit];
    ctx.fillStyle = colours[role] ?? '#888888';
    ctx.strokeStyle = '#1b1612';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (spike) {
      ctx.moveTo(cx - rw / 2, cy + rh / 2);
      ctx.lineTo(cx, cy - rh / 2);
      ctx.lineTo(cx + rw / 2, cy + rh / 2);
      ctx.closePath();
    } else ctx.rect(cx - rw / 2, cy - rh / 2, rw, rh);
    ctx.fill();
    if (role !== 'eyes') ctx.stroke();
  }
}
