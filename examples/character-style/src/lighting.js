import * as T from 'three';
import { roles } from './roles.js';

export function uniformSet() {
  const u = {};
  for (const key of ['Shadow', 'Sun', 'Edge', 'Ink', 'SkinShade', 'HairShine', 'LightColor']) {
    u['ks' + key] = { value: new T.Color() };
  }
  for (const key of ['Threshold', 'Softness', 'Depth', 'Saturation', 'Highlight', 'Outline', 'Rim', 'Exposure']) {
    u['ks' + key] = { value: 0 };
  }
  return Object.assign(u, {
    ksLight: { value: new T.Vector3(-0.78, 0.46, 0.6).normalize() },
    ksHeadX: { value: new T.Vector3(1, 0, 0) },
    ksHeadZ: { value: new T.Vector3(0, 0, 1) },
    ksHeadY: { value: new T.Vector3(0, 1, 0) },
    ksViewport: { value: new T.Vector2(1440, 900) },
    ksFaceMap: { value: null },
    ksStrength: { value: 1 }
  });
}

export function writePreset(u, p) {
  for (const [k, value] of Object.entries(p)) {
    const entry = u['ks' + k[0].toUpperCase() + k.slice(1)];
    if (!entry) continue;
    if (entry.value?.isColor) entry.value.set(value);
    else entry.value = value;
  }
}

// Keep Three's projection, skinning, morphs, alpha cutout, fog and output color conversion.
// The paint step works in linear color, before the built-in opaque fragment.
const declarations = `
#include <shadowmask_pars_fragment>
uniform vec3 ksLight, ksLightColor, ksHeadX, ksHeadY, ksHeadZ;
uniform vec3 ksShadow, ksSun, ksEdge, ksInk, ksSkinShade, ksHairShine;
uniform float ksThreshold, ksSoftness, ksDepth, ksSaturation, ksRim, ksHighlight, ksExposure, ksStrength;
uniform int ksRole;
#ifdef KS_FACE_UV
  uniform sampler2D ksFaceMap;
  varying vec2 ksFaceUV;
#endif
float band(float a, float b, float x) {
  float s = ksSoftness + 0.55 * fwidth(x);
  return smoothstep(a - s, b + s, x);
}
`;

const surface = `
vec3 N = normalize(normal);
vec3 L = normalize(mat3(viewMatrix) * ksLight);
vec3 V = normalize(vViewPosition);
vec3 H = normalize(L + V + vec3(0.00001));
float NoL = dot(N, L);
float NoV = clamp(dot(N, V), 0., 1.);
float grazing = 1.0 - NoV;
float reach = smoothstep(-0.8, 0.15, NoL);
float bounce = dot(N, mat3(viewMatrix) * vec3(0., 1., 0.)) * 0.5 + 0.5;
float castLight = getShadowMask();
bool face = ksRole == 3;
bool skin = ksRole == 2 || face;
bool hair = ksRole == 4;
bool metal = ksRole == 5;
bool leather = ksRole == 6;
float cut = ksThreshold - (skin ? 0.13 : 0.);
float direct = band(cut - 0.018, cut + 0.018, NoL);
direct = mix(direct, smoothstep(-0.56, 0.98, NoL), hair ? 0.40 : 0.18);
direct *= mix(0.2, 1.0, castLight);
#ifdef KS_FACE_UV
  // ToonLab bakes a sweep towards local -X. Mirror only the lookup, never the source UV.
  vec2 localLight = vec2(dot(ksLight, -ksHeadX), dot(ksLight, ksHeadZ));
  float front = localLight.y / max(length(localLight), 0.001);
  float sweep = clamp((1.0 - front) * 0.50 + (ksThreshold - 0.21) * 0.24, 0., 1.);
  vec2 lookup = vec2(localLight.x < 0.0 ? 1.0 - ksFaceUV.x : ksFaceUV.x, ksFaceUV.y);
  float level = texture2D(ksFaceMap, lookup).r;
  float width = max(0.008, 0.33 * ksSoftness + fwidth(level) * 0.75);
  float litFace = smoothstep(sweep - width, sweep + width, level);
  float headFacing = dot(N, mat3(viewMatrix) * ksHeadZ);
  direct = mix(direct, litFace * mix(0.33, 1., castLight), smoothstep(-0.18, 0.20, headFacing));
#endif
vec3 base = diffuseColor.rgb;
float luma = dot(base, vec3(.2126, .7152, .0722));
base = max(vec3(0.), mix(vec3(luma), base, ksSaturation));
vec3 shade = skin ? ksSkinShade : ksShadow;
shade = mix(vec3(1.), shade, ksDepth);
vec3 bright = ksSun * ksLightColor;
if (skin) bright = mix(bright, vec3(1.0,.96,.965), .58);
vec3 paint = base * mix(shade * (0.82 + bounce * 0.16), bright, direct);
if (skin) paint *= .90 + .075 * smoothstep(-.32,.94,NoL);
float nlH = max(0., dot(N, H));
float rim = smoothstep(.48, .86, grazing) * smoothstep(-.32, .65, NoL);
vec3 glint = ksEdge * rim * ksRim * (skin ? .11 : .38);
if (hair) {
  vec3 up = mat3(viewMatrix) * ksHeadY;
  float ny = dot(N, up);
  float flow = clamp(dot(up, H), -.96, .96);
  // A broad grazing lobe and a much thinner companion, oriented about the head.
  float axis = ny - flow * .52;
  float wrap = smoothstep(.18, .88, nlH) * mix(.24, 1., direct);
  float stripe = (1. - smoothstep(.038, .14, abs(axis - .12))) * wrap;
  float fine = (1. - smoothstep(.009, .036, abs(axis + .082))) * wrap;
  glint += ksHairShine * ksHighlight * (.38 * stripe + .14 * fine + .085 * pow(nlH, 8.));
  paint *= 0.80 + 0.2 * bounce;
} else if (metal) {
  float split = band(.36, .41, bounce);
  paint = base * mix(ksShadow * .58, bright, split) * (.58 + .55 * reach);
  glint += ksHighlight * (vec3(.86, .92, 1.) * pow(nlH, 32.) + .26 * band(.91, .95, nlH) + .38 * grazing);
} else if (leather) {
  glint += ksHighlight * (.24 * pow(nlH, 19.) + .12 * grazing * grazing) * ksSun;
} else if (ksRole == 7) {
  paint = base * mix(vec3(.87), bright, .36);
  glint *= .12;
} else if (!skin) {
  glint += ksHighlight * ksSun * .036 * pow(nlH, 8.) * direct;
}
float silk = skin ? .13 : .32;
paint = mix(paint, ksInk * .54, smoothstep(.69, .96, grazing) * silk);
outgoingLight = (paint + glint) * ksExposure * ksStrength + totalEmissiveRadiance;
#include <opaque_fragment>
`;

function materialFor(source) {
  const m = new T.MeshPhongMaterial();
  for (const key of ['name', 'map', 'alphaMap', 'alphaTest', 'alphaHash', 'transparent',
    'opacity', 'depthWrite', 'depthTest', 'side', 'vertexColors', 'flatShading', 'visible',
    'normalMap', 'emissiveMap', 'emissiveIntensity', 'fog', 'forceSinglePass', 'blending',
    'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'premultipliedAlpha']) {
    if (source[key] != null) m[key] = source[key];
  }
  if (source.color) m.color.copy(source.color);
  if (source.emissive) m.emissive.copy(source.emissive);
  if (source.normalScale) m.normalScale.copy(source.normalScale);
  m.toneMapped = false;
  return m;
}

export function paintMaterial(slot, u, baked) {
  const m = materialFor(slot.material);
  const faceMap = slot.role === 'face' && baked;
  m.customProgramCacheKey = () => faceMap ? 'kanata-face-v1' : 'kanata-surface-v1';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, { ksRole: { value: roles.indexOf(slot.role) } });
    if (faceMap) {
      shader.vertexShader = 'attribute vec4 toonBake; varying vec2 ksFaceUV;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nksFaceUV = toonBake.xy;');
      shader.fragmentShader = '#define KS_FACE_UV\n' + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', declarations + '\nvoid main() {')
      .replace('#include <opaque_fragment>', surface);
  };
  return m;
}

export function outlineMaterial(slot, u) {
  const m = materialFor(slot.material);
  m.side = T.BackSide;
  m.depthWrite = false;
  m.customProgramCacheKey = () => 'kanata-stroke-v1';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {ksInk:u.ksInk, ksViewport:u.ksViewport, ksOutline:u.ksOutline});
    shader.vertexShader = 'uniform vec2 ksViewport; uniform float ksOutline;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 projectedN = projectionMatrix * vec4(-normalize(transformedNormal), 0.0);
        vec2 outward = (projectedN.xy - projectedN.w * gl_Position.xy / max(0.001, gl_Position.w)) * ksViewport;
        gl_Position.xy += (outward / max(length(outward), 1e-5)) * (2.0 * ksOutline / ksViewport) * gl_Position.w;
        gl_Position.z += 0.00006 * gl_Position.w;
      `);
    shader.fragmentShader = 'uniform vec3 ksInk;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = ksInk;\n#include <opaque_fragment>');
  };
  return m;
}
