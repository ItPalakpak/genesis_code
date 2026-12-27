// Smoothed edges for the smooth style. The canvas itself draws without: smoothing is fixed when a canvas is made. So a
// layer is drawn into a buffer first and copied to the canvas, in one of two ways (a layer's `look.edges`):
// 'samples' (the planet): several samples a pixel, the finest edges, but on a street it doubles the drawing time;
// 'filter' (the street): one sample, then a filter that softens the jagged edges it finds (FXAA), about 1 ms.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const SAMPLES = 4;

// A buffer that stores and blends colours exactly as the canvas does. three.js gives other buffers linear colours, in
// which see-through things (the planet's glow) come out far too strong. The flag that picks the canvas's way is the one
// it sets on a headset's buffers; after a three.js upgrade, compare the glow with the Blocks style.
function canvasLike(size, samples) {
  const buffer = new THREE.WebGLRenderTarget(size.x, size.y, {
    samples,
    colorSpace: THREE.SRGBColorSpace,
    internalFormat: 'RGBA8', // or its two halves get different formats, and nothing is drawn
    minFilter: THREE.LinearFilter, // the filter reads between pixels; a plain copy reads right on them
    magFilter: THREE.LinearFilter,
  });
  buffer.isXRRenderTarget = true;
  return buffer;
}

export function fineEdges(renderer) {
  const size = new THREE.Vector2();
  let buffer = null; // made on first use, so a visit without the smooth style costs nothing
  const release = () => {
    buffer?.dispose();
    buffer = null;
  };
  const copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // the colours are the canvas's own already: copied as they are
      fragmentShader:
        'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }',
      depthTest: false,
      depthWrite: false,
    }),
  );
  const filter = new FullScreenQuad(
    new THREE.ShaderMaterial({ ...FXAAShader, uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms), depthTest: false, depthWrite: false }), // prettier-ignore
  );
  return {
    render(scene, camera, how) {
      renderer.getDrawingBufferSize(size);
      const samples = how === 'samples' ? SAMPLES : 0;
      if (buffer && buffer.samples !== samples) release();
      buffer ??= canvasLike(size, samples);
      buffer.setSize(size.x, size.y); // does nothing unless the size changed
      renderer.setRenderTarget(buffer);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const last = samples ? copy : filter;
      last.material.uniforms.tDiffuse.value = buffer.texture;
      last.material.uniforms.resolution?.value.set(1 / size.x, 1 / size.y);
      last.render(renderer);
    },
    // Gives the buffer's memory back while other layers are on screen.
    release,
  };
}
