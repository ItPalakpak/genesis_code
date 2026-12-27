import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { groundTone, outlineOf, vivid } from './toon.js';
import { windowLight } from './windows.js';

const lightness = (colour) => colour.getHSL({}).l;

describe('the smooth style on streets', () => {
  it('keeps snow and ice from burning out, and leaves other ground as vivid as ever', () => {
    expect(lightness(vivid('#f4f8fb'))).toBeGreaterThan(0.9);
    expect(lightness(groundTone('#f4f8fb'))).toBeCloseTo(0.86, 5);
    expect(groundTone('#5aa64a').getHex()).toBe(vivid('#5aa64a').getHex());
  });

  it('darkens outlines with the night, and tells the three kinds of line apart', () => {
    const shape = new THREE.BoxGeometry();
    const plain = outlineOf(new THREE.Mesh(shape), 0.1).material;
    const even = outlineOf(new THREE.InstancedMesh(shape, undefined, 1), 0.1, true).material;
    expect(plain.customProgramCacheKey()).not.toBe(even.customProgramCacheKey());
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' }; // prettier-ignore
    plain.onBeforeCompile(shader);
    expect(shader.uniforms.uDark).toBe(windowLight.uDark);
    expect(shader.uniforms.uWidth.value).toBe(0.1);
    expect(shader.fragmentShader).toContain('uDark;');
  });
});
