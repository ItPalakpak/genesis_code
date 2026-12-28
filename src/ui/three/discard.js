// Takes a group out of the scene and gives back what it holds on the graphics card. Textures are cached and stay.
export function discard(group) {
  group.removeFromParent();
  group.traverse((o) => {
    o.dispose?.(); // the places of an InstancedMesh
    o.geometry?.dispose();
    [].concat(o.material ?? []).forEach((mat) => mat.dispose());
  });
}
