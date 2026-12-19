import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges every static mesh under `root` into one mesh per material.
 * Objects flagged with userData.noMerge (or inside a dynamic group) are kept
 * as-is. This keeps draw calls low while preserving all placement work.
 */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];

  const isDynamic = (obj) => {
    let p = obj;
    while (p && p !== root) {
      if (p.userData.dynamic) return true;
      p = p.parent;
    }
    return false;
  };

  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (o.userData.noMerge) return;
    if (Array.isArray(o.material)) return;
    if (isDynamic(o)) return;
    if (!o.geometry || !o.geometry.attributes.position) return;

    let geo = o.geometry.clone();
    const mtx = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    geo.applyMatrix4(mtx);
    if (geo.index) geo = geo.toNonIndexed();
    for (const name of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) {
      const n = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    for (const name of Object.keys(geo.morphAttributes)) delete geo.morphAttributes[name];

    const key = o.material.uuid;
    if (!buckets.has(key)) {
      buckets.set(key, { material: o.material, geos: [], cast: false, receive: false });
    }
    const b = buckets.get(key);
    b.geos.push(geo);
    b.cast = b.cast || o.castShadow;
    b.receive = b.receive || o.receiveShadow;
    toRemove.push(o);
  });

  for (const o of toRemove) {
    if (o.parent) o.parent.remove(o);
  }

  const mergedGroup = new THREE.Group();
  mergedGroup.name = 'merged-static';
  for (const b of buckets.values()) {
    if (!b.geos.length) continue;
    let geo = null;
    try {
      geo = mergeGeometries(b.geos, false);
    } catch (e) {
      geo = null;
    }
    for (const g of b.geos) g.dispose();
    if (!geo) continue;
    const m = new THREE.Mesh(geo, b.material);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    mergedGroup.add(m);
  }
  root.add(mergedGroup);
  mergedGroup.updateMatrixWorld(true);
  return mergedGroup;
}
