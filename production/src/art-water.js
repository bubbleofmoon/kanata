// 相模湾海面与远岛：程序化着色器呈现清晰海平线、青蓝渐变和缓慢波纹，白模保持中性浅灰。
// 全部在着色器或确定性低模中生成，不读取外部贴图。

import * as THREE from 'three';
import { GeometryBuffer, DEG, hashText, mulberry32 } from './art-geometry.js';

const SEA_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorld = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SEA_FRAGMENT = /* glsl */ `
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uWaveLight;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uWhite;
varying vec3 vWorld;

void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 viewDir = normalize(toCam);

  if (uWhite > 0.5) {
    vec3 col = mix(uShallowColor, uDeepColor, smoothstep(140.0, 900.0, dist));
    col = mix(col, uHorizonColor, smoothstep(620.0, 1120.0, dist) * 0.45);
    gl_FragColor = vec4(col, 1.0);
  } else {
    float t = uTime;
    vec3 p = vWorld;
    // 近岸偏青绿、远海偏湛蓝；保留海平线附近的饱和蓝，避免被雾洗成白纸。
    float farMix = smoothstep(90.0, 760.0, dist);
    vec3 col = mix(uShallowColor, uDeepColor, farMix * 0.88);
    // 三道缓慢推进的波带，远处更密更细。
    float phaseA = p.x * 0.078 + p.z * 0.152 + t * 0.55 + sin(p.x * 0.031 + t * 0.11) * 1.6;
    float phaseB = p.x * 0.19 - p.z * 0.12 - t * 0.82 + sin(p.z * 0.052 - t * 0.17) * 1.1;
    float phaseC = p.x * 0.42 + p.z * 0.29 + t * 1.05;
    float wA = sin(phaseA);
    float wB = sin(phaseB);
    float wC = sin(phaseC);
    float band = smoothstep(0.58, 0.9, wA * 0.52 + wB * 0.32 + wC * 0.16);
    float glintLine = smoothstep(0.82, 0.985, wA * 0.35 + wC * 0.25 + wB * 0.4 + 0.25);
    col = mix(col, uWaveLight, band * 0.24 * (1.0 - farMix * 0.45));
    col = mix(col, vec3(0.94, 0.985, 1.0), glintLine * 0.22 * (1.0 - farMix * 0.72));

    // 斜向高光：用主波带解析斜率近似波面法线。
    float slopeX = -0.16 * cos(phaseA) - 0.11 * cos(phaseB) * 0.7;
    float slopeZ = -0.19 * cos(phaseA) - 0.08 * cos(phaseB) - 0.06 * cos(phaseC);
    vec3 normal = normalize(vec3(slopeX, 1.0, slopeZ));
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 64.0) * 0.35 + pow(max(dot(normal, halfVec), 0.0), 14.0) * 0.05;
    col += uSunColor * spec * (1.0 - farMix * 0.7);

    // 远海与天际薄雾混合，但保留比天空更深的蓝色带，让海平线可辨。
    col = mix(col, uHorizonColor, smoothstep(520.0, 1120.0, dist) * 0.42);
    gl_FragColor = vec4(col, 1.0);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSeaMaterial(key, mode, entry) {
  const cfg = (mode === 'white' ? entry?.white : entry?.summer) ?? {};
  const white = mode === 'white';
  const uniforms = {
    uDeepColor: { value: new THREE.Color(white ? '#cfd2d3' : '#2a7fbd') },
    uShallowColor: { value: new THREE.Color(white ? '#dfe1e1' : '#58bdd0') },
    uWaveLight: { value: new THREE.Color('#9fe5ef') },
    uHorizonColor: { value: new THREE.Color(white ? '#e6e8e8' : '#a9d6ea') },
    uSunColor: { value: new THREE.Color('#fff2d6') },
    uSunDir: { value: new THREE.Vector3(-0.48, 0.78, -0.4).normalize() },
    uTime: { value: 0 },
    uWhite: { value: white ? 1 : 0 },
  };
  if (!white && cfg.color) uniforms.uDeepColor.value.set(cfg.color);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SEA_VERTEX,
    fragmentShader: SEA_FRAGMENT,
    fog: false,
  });
  material.name = `${key}:${mode}`;
  material.userData.sea = true;
  material.userData.mode = mode;
  return material;
}

// 远岛：低矮起伏的海岬剪影，多个重叠低丘组成，用冷暖蓝绿顶点色和雾化拉开距离。
export function appendIslands(getBuf, model) {
  const buf = getBuf('summerIsland', { castShadow: false, receiveShadow: false });
  if (!buf) return;
  const distant = model.entities?.find((e) => e.type === 'distant');
  const base = distant?.geometry ?? { bearingDeg: 196, distanceMetres: 520, heightMetres: 34, widthMetres: 210 };
  const rand = mulberry32(hashText('islands-layered-v2'));
  const islands = [
    { bearing: base.bearingDeg - 5.2, dist: base.distanceMetres + 75, width: base.widthMetres * 0.82, height: base.heightMetres * 0.62 },
    { bearing: base.bearingDeg, dist: base.distanceMetres, width: base.widthMetres, height: base.heightMetres * 0.82 },
    { bearing: base.bearingDeg + 5.6, dist: base.distanceMetres + 120, width: base.widthMetres * 1.1, height: base.heightMetres * 0.52 },
    { bearing: base.bearingDeg + 12.5, dist: base.distanceMetres + 245, width: base.widthMetres * 0.9, height: base.heightMetres * 0.36 },
    { bearing: base.bearingDeg - 14.0, dist: base.distanceMetres + 210, width: base.widthMetres * 0.66, height: base.heightMetres * 0.4 },
  ];
  const addMound = (cx, cz, radius, height, seedShift) => {
    const segments = 9;
    const rings = [
      { r: radius, y: -0.6, shade: [0.78, 0.86, 0.93] },
      { r: radius * 0.72, y: height * 0.52, shade: [0.88, 0.94, 0.97] },
      { r: radius * 0.36, y: height * 0.88, shade: [1.02, 1.04, 1.03] },
    ];
    const ringPts = rings.map((ring, ri) => {
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const ang = (i / segments) * Math.PI * 2 + ri * 0.25;
        const wobble = 0.86 + 0.26 * (0.5 + 0.5 * Math.sin(ang * 2 + seedShift * 1.7 + ri));
        pts.push({
          x: cx + Math.cos(ang) * ring.r * wobble,
          y: ring.y + Math.sin(ang * 3 + seedShift) * height * 0.04,
          z: cz + Math.sin(ang) * ring.r * wobble,
          c: ring.shade,
        });
      }
      return pts;
    });
    const apex = { x: cx + Math.sin(seedShift) * radius * 0.06, y: height, z: cz + Math.cos(seedShift) * radius * 0.05, c: [1.1, 1.08, 1.04] };
    const upHint = { x: 0, y: 1, z: 0 };
    for (let ri = 0; ri < ringPts.length - 1; ri++) {
      const a = ringPts[ri];
      const b = ringPts[ri + 1];
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        buf.tri(a[i], a[j], b[j], a[i].c, upHint);
        buf.tri(a[i], b[j], b[i], a[i].c, upHint);
      }
    }
    const top = ringPts[ringPts.length - 1];
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      buf.tri(top[i], top[j], apex, [1.04, 1.05, 1.03], upHint);
    }
  };
  for (const isl of islands) {
    const bearing = isl.bearing * DEG;
    const cx = Math.sin(bearing) * isl.dist;
    const cz = -Math.cos(bearing) * isl.dist;
    const sideX = Math.cos(bearing);
    const sideZ = Math.sin(bearing);
    for (let k = 0; k < 3; k++) {
      const t = (k - 1) * 0.5 + (rand() - 0.5) * 0.18;
      const radius = isl.width * (0.34 + rand() * 0.16) * (k === 1 ? 1.12 : 0.9);
      const height = isl.height * (k === 1 ? 1.0 : 0.62 + rand() * 0.22);
      addMound(cx + sideX * t * isl.width, cz + sideZ * t * isl.width, radius, height, rand() * 6.28);
    }
  }
}

export function createSeaGeometryBuffer() {
  return new GeometryBuffer();
}
