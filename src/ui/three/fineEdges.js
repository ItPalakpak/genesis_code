// Smoothed edges for the layers that need them (the smooth planet). The canvas itself draws without: smoothing is
// fixed when a canvas is made, and it would make streets take about 70% longer to draw. So such a layer is drawn into
// a multisampled buffer first and copied to the canvas.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const SAMPLES = 4;

// A buffer that stores and blends colours exactly as the canvas does. three.js gives other buffers linear colours, in
// which see-through things (the planet's glow) come out far too strong. The flag that picks the canvas's way is the one
// it sets on a headset's buffers; after a three.js upgrade, compare the glow with the Blocks style.
function canvasLike(size) {
  const buffer = new THREE.WebGLRenderTarget(size.x, size.y, {
    samples: SAMPLES,
    colorSpace: THREE.SRGBColorSpace,
    internalFormat: 'RGBA8', // or its two halves get different formats, and nothing is drawn
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  buffer.isXRRenderTarget = true;
  return buffer;
}

export function fineEdges(renderer) {
  const size = new THREE.Vector2();
  let buffer = null; // made on first use, so a visit without smooth planets costs nothing
  const copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { picture: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // the colours are the canvas's own already: copied as they are
      fragmentShader:
        'uniform sampler2D picture; varying vec2 vUv; void main() { gl_FragColor = texture2D(picture, vUv); }',
      depthTest: false,
      depthWrite: false,
    }),
  );
  return {
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      buffer ??= canvasLike(size);
      buffer.setSize(size.x, size.y); // does nothing unless the size changed
      renderer.setRenderTarget(buffer);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      copy.material.uniforms.picture.value = buffer.texture;
      copy.render(renderer);
    },
    // Gives the buffer's memory back while other layers are on screen.
    release() {
      buffer?.dispose();
      buffer = null;
    },
  };
}
