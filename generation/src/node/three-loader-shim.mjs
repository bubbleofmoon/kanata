// 在 Node 中用 Three.js r180 GLTFLoader 做数据级回读（不渲染、不声称浏览器画面）。
// 为内嵌 PNG 贴图提供最小 Image 桩，验证 GLB 可被 Three.js 解析。
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findDepsRoot } from './deps.mjs';

export class GLTFLoaderShim {
  static async checkFile(path) {
    const deps = findDepsRoot();
    if (typeof globalThis.self === 'undefined') {
      globalThis.self = globalThis;
      globalThis.URL.createObjectURL ||= () => 'blob:kanata-offline';
      globalThis.URL.revokeObjectURL ||= () => {};
    }
    if (typeof globalThis.createImageBitmap === 'undefined') {
      globalThis.createImageBitmap = async () => ({ width: 64, height: 64, close() {} });
    }
    if (typeof globalThis.document === 'undefined') {
      globalThis.document = {
        createElementNS: () => {
          const listeners = {};
          return {
            addEventListener(t, f) {
              listeners[t] = f;
            },
            removeEventListener() {},
            set src(_v) {
              setTimeout(() => listeners.load?.(), 0);
            },
            width: 64,
            height: 64,
          };
        },
      };
    }
    const THREE = await import(pathToFileURL(join(deps, 'three/build/three.module.js')).href);
    const { GLTFLoader } = await import(
      pathToFileURL(join(deps, 'three/examples/jsm/loaders/GLTFLoader.js')).href
    );
    const buf = await readFile(path);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.parse(ab, '', resolve, reject));
    let meshes = 0,
      vertices = 0,
      withColor = 0,
      withNormal = 0,
      withUv = 0,
      texturedMaterials = 0,
      transparentMaterials = 0;
    const nodeNames = [];
    gltf.scene.traverse((o) => {
      if (o.name) nodeNames.push(o.name);
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      vertices += g.getAttribute('position')?.count || 0;
      if (g.getAttribute('color')) withColor++;
      if (g.getAttribute('normal')) withNormal++;
      if (g.getAttribute('uv')) withUv++;
      if (o.material?.map) texturedMaterials++;
      if (o.material?.transparent) transparentMaterials++;
    });
    return {
      ok: true,
      threeVersion: THREE.REVISION,
      meshes,
      vertices,
      withColor,
      withNormal,
      withUv,
      texturedMaterials,
      transparentMaterials,
      nodeCount: nodeNames.length,
      sampleNodeNames: nodeNames.slice(0, 10),
    };
  }
}
export const GLTFLoader = GLTFLoaderShim;
