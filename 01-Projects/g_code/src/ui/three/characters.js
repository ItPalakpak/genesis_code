// Characters in 3D: the same 16×24 pixel sprites as the 2D map, as billboards that always face the camera,
// standing on top of their tile's column. Tier ring at the feet, accent ring when selected, a marker over the one you control.
import * as THREE from 'three';
import { TIERS, BASE, W } from '../../game/world.js';
import { state, characters, colourOf } from '../../game/state.js';
import { clamp } from '../../game/sim.js';
import { tileToWorld, streetHeight } from '../../game/space.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { spriteCanvas } from '../pixelArt.js';
import { THEME_EVENT } from '../theme.js';

const MAX_RING = 6;
const WALK_EASE = 0.18; // share of the remaining distance a sprite covers each frame, so steps glide
const SNAP_DISTANCE = 3; // further than this (a jump, a new layer) and the sprite just appears there
const LABEL_HEIGHT = 0.42;

const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };
function refreshTheme() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
}

const textures = new WeakMap(); // sprite canvas → texture; the canvases are cached, so are these
function textureOf(canvas) {
  if (!textures.has(canvas)) {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(canvas, t);
  }
  return textures.get(canvas);
}

function flatRing(inner, outer, colour, opacity) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 28),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// Name · tier in the map label style: paper text with an ink outline.
function labelSprite(text) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '600 28px "IBM Plex Mono", monospace';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 16;
  canvas.height = 40;
  ctx.font = font;
  ctx.lineWidth = 6;
  ctx.strokeStyle = theme.ink;
  ctx.fillStyle = theme.paper;
  ctx.strokeText(text, 8, 29);
  ctx.fillText(text, 8, 29);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
  sprite.scale.set((LABEL_HEIGHT * canvas.width) / canvas.height, LABEL_HEIGHT, 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 2; // labels stay readable in front of buildings
  sprite.userData.text = text;
  return sprite;
}

function disposeObject(o) {
  o.geometry?.dispose();
  const map = o.material.map;
  if (map && !textures.has(map.image)) map.dispose(); // label textures; sprite textures are cached and reused
  o.material.dispose();
}

export function createCharacters(scene) {
  refreshTheme();
  document.addEventListener(THEME_EVENT, refreshTheme);
  const group = new THREE.Group();
  scene.add(group);
  const entries = new Map(); // character → { sprite, ring, at }
  const selectedRing = flatRing(0.5, 0.62, theme.accent, 1);
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial());
  const labels = new Map(); // character → label sprite
  group.add(selectedRing, marker);

  function entryFor(c) {
    if (!entries.has(c)) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5 }));
      sprite.scale.set(1, 1.5, 1);
      sprite.center.set(0.5, 0); // anchored at the feet
      sprite.userData.character = c;
      const ring = flatRing(0.34, 0.42, 0xffffff, 0.6);
      group.add(sprite, ring);
      entries.set(c, { sprite, ring, at: null });
    }
    return entries.get(c);
  }

  function place(e, target) {
    if (!e.at || e.at.distanceTo(target) > SNAP_DISTANCE) e.at = target.clone();
    else e.at.lerp(target, WALK_EASE);
    e.sprite.position.copy(e.at);
    e.ring.position.set(e.at.x, e.at.y + 0.02, e.at.z);
  }

  function remove(...objects) {
    group.remove(...objects);
    objects.forEach(disposeObject);
  }

  function dropLabel(c) {
    remove(labels.get(c));
    labels.delete(c);
  }

  function drop(c) {
    const e = entries.get(c);
    remove(e.sprite, e.ring);
    entries.delete(c);
    if (labels.has(c)) dropLabel(c);
  }

  function syncLabel(c, show, at) {
    const text = c.name + ' · ' + TIERS[c.t].name;
    let label = labels.get(c);
    if (label && (!show || label.userData.text !== text)) {
      dropLabel(c);
      label = null;
    }
    if (!show) return;
    if (!label) {
      label = labelSprite(text);
      labels.set(c, label);
      group.add(label);
    }
    label.position.set(at.x, at.y + 1.75, at.z);
  }

  // Called every frame: adds, moves and removes sprites to match the current view's characters.
  function sync(view, seed) {
    const alive = new Set(characters());
    for (const c of [...entries.keys()]) if (!alive.has(c)) drop(c);

    selectedRing.visible = marker.visible = false;
    for (const c of alive) {
      const e = entryFor(c);
      const p = tileToWorld(c.x, c.y);
      place(e, new THREE.Vector3(p.x, streetHeight(view.g[c.y * W + c.x], c.x, c.y, seed), p.z));

      const colour = colourOf(c);
      const frame = (state.frame + c.x) % 2;
      e.sprite.material.map = textureOf(spriteCanvas(frame, lookOf(c.name, colour, c.hurt)));
      const ring = clamp(c.t - BASE[view.L], 0, MAX_RING); // bigger ring = stronger than this layer's base tier
      e.ring.scale.setScalar(1 + ring * 0.18);
      e.ring.material.color.set(colour);

      if (c === state.selected) {
        selectedRing.visible = true;
        selectedRing.material.color.set(theme.accent);
        selectedRing.position.set(e.at.x, e.at.y + 0.03, e.at.z);
      }
      if (c === state.controlled) {
        marker.visible = true;
        marker.material.color.set(theme.paper);
        marker.position.set(e.at.x, e.at.y + 1.7 + (state.frame % 2) * 0.06, e.at.z);
      }
      syncLabel(c, c === state.selected || c === state.controlled, e.at);
    }
  }

  // Empty the group when the layer changes, so nobody glides across from the last view.
  function clear() {
    for (const c of [...entries.keys()]) drop(c);
  }

  const sprites = () => [...entries.values()].map((e) => e.sprite);

  return { sync, clear, sprites };
}
