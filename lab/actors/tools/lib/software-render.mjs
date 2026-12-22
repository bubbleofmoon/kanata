/**
 * 轻量 CPU 投影/光栅器，仅用于在无浏览器环境下核对自制场景的轮廓、姿势与遮挡。
 * 它不是 Three.js WebGL 渲染器，也不替代真实浏览器截图；输出图片会在报告中明确标注。
 */
import * as THREE from '../../../../examples/sakura/node_modules/three/build/three.module.js';
import { encodePng } from './png.mjs';

export function renderScenePng(scene, camera, width = 640, height = 480, opts = {}) {
  const bg = opts.background || [0.12, 0.14, 0.18];
  const color = new Uint8Array(width * height * 4);
  const depth = new Float32Array(width * height).fill(Infinity);
  for (let i = 0; i < width * height; i++) {
    color[i * 4] = Math.round(bg[0] * 255);
    color[i * 4 + 1] = Math.round(bg[1] * 255);
    color[i * 4 + 2] = Math.round(bg[2] * 255);
    color[i * 4 + 3] = 255;
  }
  scene.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const viewProj = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const lightDir = new THREE.Vector3(0.42, 0.78, 0.58).normalize();
  const tmp = new THREE.Vector3();
  const camSpace = new THREE.Vector3();
  const meshes = [];
  scene.traverse((obj) => {
    if (obj.isMesh && obj.visible) meshes.push(obj);
  });
  for (const obj of meshes) {
    const geom = obj.geometry;
    const pos = geom.attributes.position;
    if (!pos) continue;
    const material = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!material) continue;
    const base = material.color ? [material.color.r, material.color.g, material.color.b] : [0.8, 0.8, 0.8];
    const vcol = geom.attributes.color;
    const uv = geom.attributes.uv;
    const matName = (material.name || '').toLowerCase();
    const world = new Array(pos.count);
    const screen = new Array(pos.count);
    const vertColor = new Array(pos.count);
    const behind = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      if (obj.isSkinnedMesh) obj.getVertexPosition(i, tmp);
      else tmp.fromBufferAttribute(pos, i);
      tmp.applyMatrix4(obj.matrixWorld);
      world[i] = tmp.clone();
      camSpace.copy(world[i]).applyMatrix4(camera.matrixWorldInverse);
      behind[i] = camSpace.z > -0.02;
      tmp.copy(world[i]).project(camera);
      screen[i] = [(tmp.x * 0.5 + 0.5) * width, (1 - (tmp.y * 0.5 + 0.5)) * height, tmp.z];
      let c = base.slice();
      if (vcol) {
        const r = vcol.getX(i),
          g = vcol.getY(i),
          b = vcol.getZ(i);
        c = [c[0] * r, c[1] * g, c[2] * b];
      }
      if (matName.includes('cloth') && uv) {
        const u = uv.getX(i),
          v = uv.getY(i);
        const stripe =
          Math.abs((u * 64) % 16) < 1.6 || Math.abs((v * 40) % 16) < 1.6;
        const pattern = stripe ? [0.16, 0.24, 0.38] : [0.9, 0.87, 0.82];
        c = [base[0] * pattern[0], base[1] * pattern[1], base[2] * pattern[2]];
      }
      vertColor[i] = c;
    }
    const index = geom.index;
    const triCount = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const ia = index ? index.getX(t * 3) : t * 3;
      const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (behind[ia] || behind[ib] || behind[ic]) continue;
      const a = world[ia],
        b = world[ib],
        c = world[ic];
      const ab = new THREE.Vector3().subVectors(b, a);
      const ac = new THREE.Vector3().subVectors(c, a);
      const n = new THREE.Vector3().crossVectors(ab, ac);
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      const doubleSided = material.side === THREE.DoubleSide;
      if (opts.cullBackFace !== false && !doubleSided) {
        const view = new THREE.Vector3().subVectors(camera.position, a);
        if (n.dot(view) < 0) continue;
      }
      const lambert = Math.max(0, n.dot(lightDir));
      const shade = 0.42 + 0.62 * lambert;
      const pa = screen[ia],
        pb = screen[ib],
        pc = screen[ic];
      const minX = Math.max(0, Math.floor(Math.min(pa[0], pb[0], pc[0])));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0])));
      const minY = Math.max(0, Math.floor(Math.min(pa[1], pb[1], pc[1])));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1])));
      const area = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (pb[1] - pa[1]);
      if (Math.abs(area) < 1e-7) continue;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5,
            py = y + 0.5;
          const w0 = ((pb[0] - px) * (pc[1] - py) - (pc[0] - px) * (pb[1] - py)) / area;
          const w1 = ((pc[0] - px) * (pa[1] - py) - (pa[0] - px) * (pc[1] - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const z = w0 * pa[2] + w1 * pb[2] + w2 * pc[2];
          const pi = y * width + x;
          if (z >= depth[pi]) continue;
          depth[pi] = z;
          for (let k = 0; k < 3; k++) {
            const col =
              (w0 * vertColor[ia][k] + w1 * vertColor[ib][k] + w2 * vertColor[ic][k]) * shade;
            color[pi * 4 + k] = Math.max(0, Math.min(255, Math.round(col * 255)));
          }
        }
      }
    }
  }
  return encodePng(width, height, color);
}
