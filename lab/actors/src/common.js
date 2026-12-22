import * as THREE from '../../../examples/sakura/node_modules/three/build/three.module.js';
import { GLTFLoader } from '../../../examples/sakura/node_modules/three/examples/jsm/loaders/GLTFLoader.js';

export { THREE, GLTFLoader };

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

export function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function base64ToBytes(b64) {
  return new Uint8Array(base64ToArrayBuffer(b64));
}

export function readGlbJson(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('不是 GLB 文件');
  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a) throw new Error('首个区块不是 JSON');
  const text = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)).replace(/\0+$/g, '').trim();
  return JSON.parse(text);
}

export async function loadGlbBytes(bytes) {
  const loader = new GLTFLoader();
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return loader.parseAsync(copy, '');
}

export function createRenderer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(opts.pixelRatio || 1);
  renderer.setSize(opts.width || canvas.width || 960, opts.height || canvas.height || 600, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1.0;
  renderer.setClearColor(opts.background ?? 0x20242c, 1);
  return renderer;
}

export function gpuInfo(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
    webgl2: renderer.capabilities.isWebGL2,
  };
}

export function addStudioLights(scene, opts = {}) {
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x30323a, opts.hemi ?? 1.1);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, opts.key ?? 2.2);
  key.position.set(2.4, 3.2, 2.8);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd0ff, opts.fill ?? 0.8);
  fill.position.set(-2.5, 1.4, 2.0);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffe6c8, opts.rim ?? 1.2);
  rim.position.set(0.6, 2.2, -3.0);
  scene.add(rim);
  return { hemi, key, fill, rim };
}

export function makeGroundGrid(scene, size = 4, color = 0x4f5866) {
  const grid = new THREE.GridHelper(size, size * 2, color, 0x303844);
  grid.position.y = 0.001;
  scene.add(grid);
  return grid;
}

const TOON_VERTEX = /* glsl */ `
#include <common>
#include <color_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
  vWorldPos = worldPos.xyz;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const TOON_FRAGMENT = /* glsl */ `
#include <common>
#include <color_pars_fragment>
uniform vec3 uBaseColor;
uniform vec3 uShadeColor;
uniform float uShadingShift;
uniform float uShadingToony;
uniform vec3 uRimColor;
uniform float uRimMix;
uniform vec3 uLightDir;
uniform sampler2D uMap;
uniform float uUseMap;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vWorldNormal);
  float ndl = dot(n, normalize(uLightDir));
  float soft = 0.08 + (1.0 - uShadingToony) * 0.35;
  float lit = smoothstep(uShadingShift - soft, uShadingShift + soft, ndl);
  vec3 base = uBaseColor;
  if (uUseMap > 0.5) {
    vec3 tex = texture2D(uMap, vUv).rgb;
    base *= tex;
  }
  vec3 color = mix(uShadeColor, base, lit);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5);
  color += uRimColor * rim * uRimMix;
  vec4 diffuseColor = vec4(color, 1.0);
  #include <color_fragment>
  gl_FragColor = diffuseColor;
}
`;

function toMToonMaterial(material, rawMaterial, whiteTexture) {
  const ext = rawMaterial?.extensions?.VRMC_materials_mtoon || {};
  const pbr = rawMaterial?.pbrMetallicRoughness || {};
  const baseFactor = pbr.baseColorFactor || [1, 1, 1, 1];
  const base = new THREE.Color(baseFactor[0], baseFactor[1], baseFactor[2]);
  const shadeArr = ext.shadeColorFactor || [
    base.r * 0.62,
    base.g * 0.62,
    base.b * 0.66,
  ];
  const rimArr = ext.parametricRimColorFactor || [0, 0, 0];
  const hasMap = !!material.map;
  const uniforms = {
    uBaseColor: { value: base },
    uShadeColor: { value: new THREE.Color(shadeArr[0], shadeArr[1], shadeArr[2]) },
    uShadingShift: { value: ext.shadingShiftFactor ?? 0.0 },
    uShadingToony: { value: ext.shadingToonyFactor ?? 0.9 },
    uRimColor: { value: new THREE.Color(rimArr[0], rimArr[1], rimArr[2]) },
    uRimMix: { value: ext.rimLightingMixFactor ?? 0.0 },
    uLightDir: { value: new THREE.Vector3(0.45, 0.78, 0.55).normalize() },
    uMap: { value: material.map || whiteTexture },
    uUseMap: { value: hasMap ? 1 : 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: TOON_VERTEX,
    fragmentShader: TOON_FRAGMENT,
    vertexColors: !!material.vertexColors,
    side: material.side,
    transparent: false,
  });
  mat.name = (material.name || 'MToon') + ' (MToon本地预览)';
  mat.userData = {
    mtoonExt: ext,
    rawMaterial,
    outlineWidthMode: ext.outlineWidthMode || 'none',
    outlineWidthFactor: ext.outlineWidthFactor ?? 0,
    note: '本地简化两段着色预览，非 pixiv three-vrm 运行时',
  };
  return mat;
}

/** 为 VRM 材质准备 MToon 开关；标准 GLB 没有该扩展时保持原材质。 */
export function createMToonRig(root, rawJson) {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const entries = [];
  const rawMaterials = rawJson.materials || [];
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const std = obj.material;
    const mats = Array.isArray(std) ? std : [std];
    mats.forEach((m, idx) => {
      const raw =
        rawMaterials.find((r) => r.name && r.name === m.name) ||
        rawMaterials.find((r) => r.extensions?.VRMC_materials_mtoon && m.name?.startsWith(r.name));
      const hasMToon = !!raw?.extensions?.VRMC_materials_mtoon;
      const entry = { mesh: obj, materialIndex: idx, standard: m, raw, hasMToon, toon: null };
      if (hasMToon) entry.toon = toMToonMaterial(m, raw, white);
      entries.push(entry);
    });
  });
  let enabled = false;
  function setMToon(flag) {
    enabled = !!flag;
    for (const e of entries) {
      if (!e.hasMToon) continue;
      if (Array.isArray(e.mesh.material)) {
        const arr = e.mesh.material.slice();
        arr[e.materialIndex] = enabled ? e.toon : e.standard;
        e.mesh.material = arr;
      } else {
        e.mesh.material = enabled ? e.toon : e.standard;
      }
    }
    return enabled;
  }
  return {
    entries,
    hasMToon: entries.some((e) => e.hasMToon),
    mtoonCount: entries.filter((e) => e.hasMToon).length,
    setMToon,
    get enabled() {
      return enabled;
    },
  };
}

export function makeSpringRig(root, rawJson) {
  const ext = rawJson.extensions?.VRMC_springBone;
  const joints = ext?.springs?.flatMap((spring) => spring.joints) || [];
  const nodes = joints.map((j) => {
    const node = rawJson.nodes?.[j.node];
    let obj = null;
    root.traverse((o) => {
      if (!obj && o.name === node?.name) obj = o;
    });
    return { param: j, object: obj, rest: obj ? obj.quaternion.clone() : null };
  });
  let enabled = false;
  let phase = 0;
  return {
    hasSpring: !!ext && joints.length > 0,
    jointCount: joints.length,
    joints: nodes.map((n) => n.param.node),
    setEnabled(v) {
      enabled = !!v;
      if (!enabled) {
        for (const n of nodes) if (n.object && n.rest) n.object.quaternion.copy(n.rest);
      }
    },
    get enabled() {
      return enabled;
    },
    update(dt, rootYawDelta = 0, speed = 0) {
      if (!enabled) return;
      phase += dt * (2.2 + speed * 0.4);
      let i = 0;
      for (const n of nodes) {
        if (!n.object || !n.rest) continue;
        const amp = Math.min(0.35, Math.abs(rootYawDelta) * 2.2 + speed * 0.035 + 0.01);
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            Math.sin(phase * 1.7 + i * 0.8) * amp * 0.7,
            0,
            Math.sin(phase * 2.3 + i * 1.1) * amp
          )
        );
        n.object.quaternion.copy(n.rest).multiply(q);
        i++;
      }
    },
  };
}

export function setBoneQuat(root, boneName, x = 0, y = 0, z = 0) {
  let bone = null;
  root.traverse((o) => {
    if (o.name === boneName) bone = o;
  });
  if (!bone) throw new Error('找不到骨骼 ' + boneName);
  bone.rotation.set(x, y, z);
  return bone;
}

export function findBone(root, name) {
  let bone = null;
  root.traverse((o) => {
    if (o.name === name) bone = o;
  });
  return bone;
}

export function setMorph(gltf, name, value) {
  const mesh = gltf.scene.getObjectByName('PassengerFace');
  if (!mesh || !mesh.morphTargetDictionary) return false;
  const idx = mesh.morphTargetDictionary[name];
  if (idx === undefined) return false;
  mesh.morphTargetInfluences[idx] = value;
  return true;
}

export function downloadText(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
