import * as T from 'three';
import { bakeFaceShadowMap } from '../vendor/toonlab/faceShadowBake.js';
import { findHeadBone } from '../vendor/toonlab/headBone.js';
import { collectSlots } from './roles.js';
import { readPreset } from './preset.js';
import { uniformSet, writePreset, outlineMaterial, paintMaterial } from './lighting.js';

export { presets, readPreset } from './preset.js';
export { roles } from './roles.js';

const mounted = new WeakSet();
const list = (v) => Array.isArray(v) ? v : [v];
const perSlot = (row, fn) => Array.isArray(row.original) ? row.slots.map(fn) : fn(row.slots[0]);

function transformedCopy(row, relative) {
  // The baker writes per-vertex attributes. Never mutate a shared source geometry.
  const geometry = row.geometry.clone();
  geometry.userData = { ...row.geometry.userData };
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const proxy = new T.Mesh(geometry, perSlot(row, (s) => ({ face: s.role === 'face' })));
  proxy.matrixAutoUpdate = false;
  proxy.matrix.multiplyMatrices(relative, row.mesh.matrixWorld);
  return proxy;
}

function bake(root, rows, forward, quality) {
  if (!quality) return null;
  const assembly = new T.Group();
  assembly.userData.toonForward = forward.toArray();
  const inverse = new T.Matrix4().copy(root.matrixWorld).invert();
  const sources = [];
  try {
    for (const row of rows) {
      if (!row.slots.some((s) => s.role === 'face')) continue;
      const proxy = transformedCopy(row, inverse);
      assembly.add(proxy);
      sources.push({ row, proxy });
    }
    if (!sources.length) return null;
    // Models with a painted nose supply their own mark. Avoid projecting a second tip.
    const painted=sources.every(({row})=>row.slots.filter(s=>s.role==='face').every(s=>s.material.userData.paintedNose===true));
    const result = bakeFaceShadowMap(assembly, {
      ...(painted?{noseRadius:0,sphereBlend:.96}:{}),
      isFaceMaterial: (slot) => slot.face,
      isWeightEligible: () => false,
      size: quality,
      angles: quality === 256 ? 48 : 32,
      depthSize: quality
    });
    if (!result) return null;
    for (const { row, proxy } of sources) {
      if (result.meshes.includes(proxy)) row.styledGeometry = proxy.geometry;
    }
    return result;
  } finally {
    for (const {row, proxy} of sources) {
      if (row.styledGeometry !== proxy.geometry) proxy.geometry.dispose();
    }
  }
}

function makeStroke(row, uniforms) {
  const { mesh, geometry } = row;
  if (row.slots.some(s => s.material.isMToonMaterial && s.material.isOutline)) return null;
  // An inverted shell on an open double-sided sheet can black out its back.
  const eligible = (s) => s.role !== 'keep' && s.role !== 'eyes' &&
    !s.material.transparent && s.material.side === T.FrontSide && !s.material.wireframe;
  if (mesh.userData.noOutline || !geometry.attributes.normal || !row.slots.some(eligible)) return null;
  const material = perSlot(row, (s) => {
    const m = outlineMaterial(s, uniforms);
    m.visible = eligible(s) && m.visible;
    return m;
  });
  const stroke = mesh.isSkinnedMesh ? new T.SkinnedMesh(geometry, material) : new T.Mesh(geometry, material);
  if (mesh.isSkinnedMesh) {
    stroke.bindMode = mesh.bindMode;
    stroke.bind(mesh.skeleton, mesh.bindMatrix);
  }
  stroke.morphTargetInfluences = mesh.morphTargetInfluences;
  stroke.morphTargetDictionary = mesh.morphTargetDictionary;
  stroke.layers.mask = mesh.layers.mask;
  stroke.userData.isKanataOutline = true;
  stroke.name = 'KanataOutline';
  stroke.raycast = () => {};
  stroke.frustumCulled = mesh.frustumCulled;
  stroke.renderOrder = mesh.renderOrder + 1;
  return stroke;
}

// Keep MToon masks, MatCaps, UV animations and authored outline geometry.
// The special face and hair paths use the WebGL paint program instead.
function tuneMToon(source, dest, role, preset) {
  const skin = role === 'skin' || role === 'face';
  dest.shadeColorFactor.set(skin ? preset.skinShade : preset.shadow)
    .lerp(source.shadeColorFactor, 1 - preset.depth);
  dest.shadingToonyFactor = 1 - preset.softness;
  dest.shadingShiftFactor = T.MathUtils.clamp(source.shadingShiftFactor + .21 - preset.threshold, -1, 1);
  dest.parametricRimColorFactor.set(preset.edge).multiplyScalar(.22 * preset.rim);
  dest.parametricRimFresnelPowerFactor = 3.6;
  dest.outlineColorFactor.set(preset.ink);
  dest.outlineWidthFactor = source.outlineWidthFactor * preset.outline;
  dest.matcapFactor.copy(source.matcapFactor).multiplyScalar(preset.highlight / .65);
  dest.update(0);
}

function axis(v, name) {
  const a = v?.isVector3 ? v.clone() : new T.Vector3().fromArray(v);
  if (!Number.isFinite(a.lengthSq()) || a.lengthSq() < 1e-8) throw new Error(name + ' 方向无效');
  return a.normalize();
}

/**
 * Bind once in the neutral pose. The caller owns the model, rig, textures and renderer.
 * Direction vectors point from the subject toward the light, in world coordinates.
 */
export function bindCharacter(root, options = {}) {
  if (!root?.isObject3D || root.isScene) throw new TypeError('请选择角色节点，不要传入整个场景。');
  if (mounted.has(root)) throw new Error('角色已绑定，请先释放原绑定。');
  const preset = readPreset(options.preset ?? 'daylight');
  const rows = collectSlots(root, options.slots ?? {});
  if (!rows.length) throw new Error('没有可着色的角色网格。');
  const head = options.head || findHeadBone(root) || root;
  const forward = axis(options.forward ?? root.userData.toonForward ?? [0, 0, 1], '角色');
  forward.y = 0;
  if (forward.lengthSq() < 1e-8) throw new Error('角色朝向需要水平分量。');
  forward.normalize();
  const size = options.faceBake ?? 128;
  if (![0, 128, 256].includes(size)) throw new Error('脸影贴图尺寸应为 0、128 或 256。');
  const u = uniformSet();
  let current = preset;
  let active = false;
  let released = false;
  root.updateWorldMatrix(true, true);
  const turn = new T.Quaternion(), relative = new T.Quaternion();
  head.getWorldQuaternion(relative).invert().multiply(root.getWorldQuaternion(turn));
  relative.multiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1), forward));
  const warnings = [];
  let baked;
  try {
    baked = bake(root, rows, forward, size);
  } catch (error) {
    warnings.push('无法烘焙脸影，保留色阶处理。' + error.message);
  }
  if (size && !baked && !warnings.length) warnings.push('无可烘焙的面部，使用普通色阶。');
  u.ksFaceMap.value = baked?.texture || null;
  writePreset(u, current);
  const pool = new Map();
  const traits = [];
  const native = [];
  for (const row of rows) {
    row.styled = perSlot(row, (s) => {
      const src = s.material;
      const useNative = src.isMToonMaterial && (src.isOutline ||
        (s.role !== 'hair' && s.role !== 'keep' && !(s.role === 'face' && row.styledGeometry)));
      if (s.role === 'keep' && !useNative) return src;
      if (!row.geometry.attributes.normal && !row.styledGeometry) return s.material;
      const key = [s.material.uuid, s.role, !!row.styledGeometry].join(':');
      if (!pool.has(key)) {
        const dst = useNative ? src.clone() : paintMaterial(s,u,!!row.styledGeometry);
        if (useNative) {
          tuneMToon(src, dst, s.role, current);
          native.push([src, dst, s.role]);
        }
        pool.set(key,dst);
        traits.push([s.material,dst]);
      }
      return pool.get(key);
    });
    row.stroke = options.outlines === false ? null : makeStroke(row,u);
    if (row.stroke) row.mesh.add(row.stroke);
  }
  const slots = rows.flatMap(r => r.slots.map(({key,role,label,origin}) => Object.freeze({key,role,label,origin})));
  const report = Object.freeze({
    slots: Object.freeze(slots), outlines: rows.filter(r => r.stroke).length, nativeMToon: native.length,
    face: !!baked, textureSize: baked ? size : 0, coveredTexels: baked?.coveredTexels || 0,
    unrecognized: slots.filter(s => s.origin === 'inferred' && s.role === 'base').length,
    warnings: Object.freeze(warnings)
  });
  const check = () => { if (released) throw new Error('角色绑定已释放。'); };
  const enable = (on) => {
    check();
    active = !!on;
    for (const r of rows) {
      r.mesh.material = active ? r.styled : r.original;
      r.mesh.geometry = active && r.styledGeometry ? r.styledGeometry : r.geometry;
      if (r.stroke) r.stroke.visible = active && current.outline > 0;
    }
  };
  const update = (lighting = {}) => {
    check();
    const { direction, color, strength, width, height } = lighting;
    if (direction) u.ksLight.value.copy(axis(direction, '主光'));
    if (color !== undefined) u.ksLightColor.value.set(color);
    if (Number.isFinite(strength)) u.ksStrength.value = T.MathUtils.clamp(strength,0,4);
    if (width > 0 && height > 0) u.ksViewport.value.set(width, height);
    head.getWorldQuaternion(turn).multiply(relative);
    u.ksHeadX.value.set(1, 0, 0).applyQuaternion(turn);
    u.ksHeadY.value.set(0, 1, 0).applyQuaternion(turn);
    u.ksHeadZ.value.set(0, 0, 1).applyQuaternion(turn);
    // VRM expressions may animate a source material while the display adapter is active.
    for (const [src,dst] of traits) {
      if (src.color) dst.color.copy(src.color);
      if (src.emissive) dst.emissive.copy(src.emissive);
      dst.opacity = src.opacity;
      dst.visible = src.visible;
      if (dst.isMToonMaterial) {
        if (dst.isOutline && !current.outline) dst.visible = false;
        for (const k of ['uvAnimationScrollXOffset','uvAnimationScrollYOffset','uvAnimationRotationPhase'])
          dst.uniforms[k].value = src.uniforms[k].value;
        dst.update(0);
      }
    }
  };
  update();
  enable(true);
  mounted.add(root);
  return {
    report, update, enable,
    get enabled() { return active; },
    get preset() { return current; },
    setPreset(value) {
      check();
      current = readPreset(value);
      writePreset(u, current);
      for (const [src,dst,role] of native) tuneMToon(src,dst,role,current);
      for (const {stroke} of rows) if (stroke) stroke.visible = active && current.outline > 0;
    },
    dispose() {
      if (released) return;
      enable(false);
      for (const r of rows) {
        if (r.stroke) {
          r.stroke.removeFromParent();
          list(r.stroke.material).forEach(m => m.dispose());
        }
        r.styledGeometry?.dispose();
      }
      for (const m of pool.values()) m.dispose();
      baked?.texture.dispose();
      released = true;
      mounted.delete(root);
    }
  };
}
