// 程序化晴空穹顶：分层晴空渐变、暖色日晕与缓慢漂移的积云/高云，全部在片元着色器中程序生成。
// 不加载贴图，不产生额外 draw call；白模模式自动切为中性浅灰天空。

import * as THREE from 'three';

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vDir = worldPos.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uTopColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uBottomColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uSummer;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm4(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += noise2(p) * amp;
    p = p * 2.03 + vec2(11.7, 5.3);
    amp *= 0.5;
  }
  return sum;
}

float fbm2(vec2 p) {
  return noise2(p) * 0.6 + noise2(p * 2.07 + vec2(3.1, 7.7)) * 0.4;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.3, h));
  col = mix(col, uTopColor, smoothstep(0.24, 0.88, h));
  if (h < 0.0) {
    col = mix(uHorizonColor, uBottomColor, clamp(-h * 7.0, 0.0, 1.0));
  }

  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * uSummer * (pow(sunDot, 220.0) * 0.75 + pow(sunDot, 7.0) * 0.07);

  if (uSummer > 0.5 && h > 0.005) {
    float horizonFade = smoothstep(0.018, 0.075, h) * (1.0 - smoothstep(0.55, 0.92, h) * 0.7);
    vec2 drift = vec2(uTime * 0.0045, uTime * 0.0015);
    // 积云层：投影到高空云平面，近地平线更舒展，留出海平线。
    vec2 uv = dir.xz / (h + 0.29) * 0.85 + drift;
    float base = fbm4(uv + vec2(3.1, 1.7));
    float detail = fbm4(uv * 1.9 + vec2(base * 0.8, 4.4) + drift * 0.6);
    float shape = base * 0.66 + detail * 0.34;
    float body = smoothstep(0.49, 0.7, shape);
    float crisp = smoothstep(0.54, 0.76, shape);
    float lit = smoothstep(0.5, 0.92, detail * 0.55 + shape * 0.6 + h * 0.35);
    vec3 cloudColor = mix(uCloudShade, uCloudLit, lit);
    cloudColor = mix(cloudColor, uHorizonColor, (1.0 - smoothstep(0.04, 0.2, h)) * 0.42);
    float alpha = body * horizonFade * 0.94;
    col = mix(col, cloudColor, alpha);
    // 高云薄纱：与积云错开高度和速度，给天空增加第二层景深。
    vec2 highUv = vec2(dir.x * 0.9 / (abs(h) + 0.34), dir.z * 3.4) + vec2(uTime * 0.0018, 0.0);
    float high = smoothstep(0.56, 0.84, fbm2(highUv * 1.35 + vec2(13.0, 2.0)));
    col = mix(col, vec3(1.0), high * smoothstep(0.2, 0.52, h) * 0.16);
    // 云边轻微透光
    col += uSunColor * uSummer * crisp * body * 0.03;
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSkyDome(scene) {
  const uniforms = {
    uTopColor: { value: new THREE.Color('#2c7fd0') },
    uMidColor: { value: new THREE.Color('#7ebbe9') },
    uHorizonColor: { value: new THREE.Color('#d9eef9') },
    uBottomColor: { value: new THREE.Color('#b9d7e8') },
    uSunColor: { value: new THREE.Color('#fff1d6') },
    uSunDir: { value: new THREE.Vector3(-0.48, 0.78, -0.4).normalize() },
    uCloudLit: { value: new THREE.Color('#ffffff') },
    uCloudShade: { value: new THREE.Color('#b7d2e9') },
    uSummer: { value: 1 },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  material.name = 'sky:procedural';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(950, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.userData.sky = true;
  scene.add(mesh);

  function setMode(mode) {
    if (mode === 'white') {
      uniforms.uSummer.value = 0;
      uniforms.uTopColor.value.set('#dededb');
      uniforms.uMidColor.value.set('#e8e8e4');
      uniforms.uHorizonColor.value.set('#f4f4f0');
      uniforms.uBottomColor.value.set('#d4d4cf');
      uniforms.uSunColor.value.set('#ffffff');
    } else {
      uniforms.uSummer.value = 1;
      uniforms.uTopColor.value.set('#2c7fd0');
      uniforms.uMidColor.value.set('#7ebbe9');
      uniforms.uHorizonColor.value.set('#d9eef9');
      uniforms.uBottomColor.value.set('#b9d7e8');
      uniforms.uSunColor.value.set('#fff1d6');
    }
  }

  function setSunDirection(dir) {
    uniforms.uSunDir.value.copy(dir).normalize();
  }

  function update(timeSeconds) {
    uniforms.uTime.value = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  }

  function dispose() {
    mesh.geometry.dispose();
    material.dispose();
  }

  return { mesh, material, uniforms, setMode, setSunDirection, update, dispose };
}
