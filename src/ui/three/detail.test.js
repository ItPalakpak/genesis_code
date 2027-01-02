import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { NAMES, P } from '../../game/world.js';
import { KERB_COLOUR } from '../../game/roads.js';
import {
  ASPHALT,
  FIGURE_ROLES,
  PAVING,
  PLAZA_COLOUR,
  cropMaterial,
  figureDetail,
  paintMaterial,
  plantMaterial,
  plantShadeOf,
  streetSurface,
  surfaceMaterial,
  wallMaterial,
  withDetail,
} from './detail.js';
import { joinedBoxes } from './joinedBoxes.js';
import { buildingGroup } from './smoothBuildings.js';
import { cropGroup } from './smoothPark.js';

// What three.js hands onBeforeCompile: the shader's text with the chunks the detail goes after.
const shaderOf = (material) => {
  const shader = {
    uniforms: {},
    vertexShader: 'void main() {\n#include <begin_vertex>\n}',
    fragmentShader: 'void main() {\n#include <color_fragment>\n}',
  };
  material.onBeforeCompile(shader);
  return shader;
};
const detailOf = (group) =>
  group.children.filter((m) => !m.userData.outline).map((m) => m.material.userData.detail ?? null);

describe('close-up detail in the smooth style', () => {
  it('tells roads, sidewalks and plazas apart, and leaves everything else as it was', () => {
    for (const grey of P.road) {
      expect(streetSurface('plaza', grey)).toBe(ASPHALT);
      expect(streetSurface(NAMES.road, grey)).toBe(ASPHALT);
    }
    expect(streetSurface('stone', KERB_COLOUR)).toBe(PAVING);
    expect(streetSurface('plaza', PLAZA_COLOUR)).toBe(PAVING);
    expect(streetSurface('plaza', '#4f8a3c')).toBeNull(); // a lawn tile
    expect(streetSurface('stone', '#a7a49c')).toBeNull(); // a bridge's concrete
    expect(streetSurface('plain', '#f2f2ee')).toBeNull(); // road paint
  });

  it('puts the detail after the colour and hands on where each point is', () => {
    const { vertexShader, fragmentShader } = shaderOf(surfaceMaterial(ASPHALT));
    expect(vertexShader).toContain('#include <begin_vertex>');
    expect(vertexShader).toContain('vDWorld = (modelMatrix * dWorld).xyz;');
    expect(fragmentShader.indexOf('#include <color_fragment>')).toBeLessThan(fragmentShader.indexOf('crack'));
    expect(fragmentShader).toContain('float dSeen(');
  });

  it("keeps a shape's own shader code and gives every kind of detail a program of its own", () => {
    const material = new THREE.MeshToonMaterial();
    material.onBeforeCompile = (shader) => (shader.fragmentShader += '\n// its own');
    withDetail(material, 'test', 'diffuseColor.rgb *= 1.0;');
    expect(shaderOf(material).fragmentShader).toContain('// its own');
    const kinds = [
      surfaceMaterial(ASPHALT),
      surfaceMaterial(PAVING),
      wallMaterial(),
      wallMaterial({ tiles: true }),
      plantMaterial('leaf'),
      plantMaterial('bark'),
      plantMaterial('petal'),
      cropMaterial(),
      paintMaterial(new THREE.MeshToonMaterial()),
      ...FIGURE_ROLES.map((role) =>
        figureDetail(new THREE.MeshToonMaterial(), role, { pivotLeg: 0.6, head: 1.3 }),
      ),
    ];
    expect(new Set(kinds.map((m) => m.customProgramCacheKey())).size).toBe(kinds.length);
    expect(wallMaterial({ tiles: true }).defines).toHaveProperty('ROOF_TILES');
  });

  it('leaves parts with no detail of their own alone', () => {
    expect(plantShadeOf('spot')).toBeNull();
    expect(plantMaterial('spot').userData.detail).toBeUndefined();
    const face = new THREE.MeshToonMaterial();
    expect(figureDetail(face, 'face', { pivotLeg: 0.6, head: 1.3 })).toBe(face);
    expect(face.userData.detail).toBeUndefined();
  });

  it('paves the roads and sidewalks a street is built of', () => {
    const boxes = joinedBoxes();
    const m = new THREE.Matrix4();
    boxes.add('plaza', P.road[1], 0, m.makeScale(1, 1, 1).setPosition(0.5, 0.5, 0.5), { x: 0, y: 0 });
    boxes.add('stone', KERB_COLOUR, 0, m.makeScale(1, 0.05, 0.25).setPosition(0.5, 1, 2), null);
    boxes.add('stone', '#a7a49c', 0, m.makeScale(1, 0.2, 1).setPosition(4.5, 1, 4.5), null);
    expect(detailOf(boxes.build()).sort()).toEqual([ASPHALT, PAVING, null].sort());
  });

  it('gives a building on its lot shops below and walls of stone their own detail', () => {
    const cubes = (mat, x0, y0 = 0) =>
      [0, 1, 2].flatMap((y) =>
        [0, 1].map((x) => ({ x: x0 + x + 0.5, y: y0 + y, z: 0.5, s: 1, mat, c: '#888888' })),
      );
    const group = buildingGroup(
      [{ cubes: [...cubes(NAMES.bld, 0), ...cubes('stone', 5)], x: 0, y: 0, z: 0 }],
      {
        outlines: false,
      },
    );
    const keys = group.children.map((m) => m.material.customProgramCacheKey());
    expect(keys.some((k) => k.includes('true true'))).toBe(true); // detail, shops
    expect(detailOf(group)).toContain('wall');
  });

  it('shades crops from their foot up', () => {
    const group = cropGroup(
      [{ x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, c: '#d9c27a', shape: 'ears', tile: { x: 0, y: 0 } }],
      {
        outlines: false,
      },
    );
    expect(detailOf(group)).toEqual(['crop']);
  });
});
