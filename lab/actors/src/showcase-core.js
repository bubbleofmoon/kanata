import { THREE, readGlbJson } from './common.js';

const UNSUPPORTED_EXTENSIONS = [
  'KHR_draco_mesh_compression',
  'KHR_texture_basisu',
  'EXT_meshopt_compression',
  'KHR_mesh_quantization',
];

/** 离线 GLB 导入前检查：给使用者可理解的中文错误，不依赖网络或解码器。 */
export function inspectGlbBytes(bytes) {
  if (!bytes || bytes.byteLength < 20) throw new Error('无法读取：文件过短或不是 GLB 二进制（需要 glTF 2.0 GLB）');
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'glTF') throw new Error('无法读取：文件头不是 glTF，可能不是 GLB 二进制');
  let json;
  try {
    json = readGlbJson(bytes);
  } catch (err) {
    throw new Error('GLB 结构损坏：' + (err?.message || err));
  }
  const required = json.extensionsRequired || [];
  const used = json.extensionsUsed || [];
  const missing = [...required, ...used].filter((x) => UNSUPPORTED_EXTENSIONS.includes(x));
  if (missing.length) {
    throw new Error(
      '缺少解码器或扩展支持：' + [...new Set(missing)].join('、') + '。离线展示台未配置该解码器，请改用未压缩内嵌 GLB。'
    );
  }
  const missingUris = [];
  (json.buffers || []).forEach((b, i) => {
    if (b.uri && !/^data:/i.test(b.uri)) missingUris.push('buffer[' + i + ']=' + b.uri);
  });
  (json.images || []).forEach((im, i) => {
    if (im.uri && !/^data:/i.test(im.uri)) missingUris.push('image[' + i + ']=' + im.uri);
  });
  if (missingUris.length) {
    throw new Error(
      '缺少外部资源：' + missingUris.join('、') + '。离线展示台只接受资源内嵌的 GLB，请先内嵌或补齐同目录文件。'
    );
  }
  return json;
}

export function validateShowcaseGltf(gltf) {
  const skinned = [];
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) skinned.push(o);
  });
  if (!skinned.length) throw new Error('样件缺少蒙皮（SkinnedMesh），无法作为动作样例回读');
  const joints = skinned[0].skeleton?.bones?.length || 0;
  if (!joints) throw new Error('样件首套骨架缺少关节');
  if (!gltf.animations?.length) throw new Error('样件没有内置动画片段');
  const clips = gltf.animations.map((a) => a.name);
  if (!clips.includes('Idle') || !clips.includes('Wave')) {
    throw new Error('样件需要同时包含 Idle 与 Wave 片段，实际为：' + clips.join('、'));
  }
  return { skinned, joints, clips };
}

/** 对片段按固定步长采样首套蒙皮关节矩阵，返回有限性与变化关节数。 */
export function sampleClipOnGltf(gltf, clipName, steps = 60, dt = 1 / 60) {
  const clip = gltf.animations.find((c) => c.name === clipName);
  if (!clip) throw new Error('片段不存在：' + clipName);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  for (const c of gltf.animations) {
    const a = mixer.clipAction(c);
    a.loop = THREE.LoopRepeat;
    actions[c.name] = a;
  }
  let skinned = null;
  gltf.scene.traverse((o) => {
    if (!skinned && o.isSkinnedMesh) skinned = o;
  });
  const bones = skinned.skeleton.bones;
  const snap = () => bones.map((b) => b.matrixWorld.toArray());
  const evaluate = (name, t) => {
    for (const [n, a] of Object.entries(actions)) {
      if (n === name) {
        a.reset();
        a.setEffectiveWeight(1);
        a.play();
      } else a.stop();
    }
    mixer.setTime(t);
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    return snap();
  };
  const initial = evaluate(clipName, 0);
  let finite = true;
  let nonFiniteAt = null;
  let maxAbsDelta = 0;
  const changed = new Set();
  for (let step = 1; step <= steps; step++) {
    const t = (step * dt) % clip.duration;
    const now = evaluate(clipName, t);
    now.forEach((m, bi) => {
      for (let k = 0; k < 16; k++) {
        if (!Number.isFinite(m[k])) {
          finite = false;
          if (nonFiniteAt === null) nonFiniteAt = { step, joint: bi };
        }
        const d = Math.abs(m[k] - initial[bi][k]);
        if (d > maxAbsDelta) maxAbsDelta = d;
        if (d > 1e-4) changed.add(bi);
      }
    });
  }
  evaluate(clipName, 0);
  return {
    clip: clipName,
    samples: steps,
    dt,
    joints: bones.length,
    changedJoints: changed.size,
    changedJointIndices: [...changed].sort((a, b) => a - b),
    finite,
    nonFiniteAt,
    maxAbsDelta,
    duration: clip.duration,
  };
}

export function defaultShowcaseState() {
  return {
    clip: 'Idle',
    time: 0,
    paused: true,
    camera: { position: [0, 1.28, 4.15], target: [0, 0.64, 0], fov: 32, preset: 'full' },
  };
}

export function serializeShowcaseState(state) {
  return JSON.stringify({
    clip: state.clip,
    time: Number(Number(state.time).toFixed(6)),
    paused: !!state.paused,
    camera: {
      position: state.camera.position.map(Number),
      target: state.camera.target.map(Number),
      fov: Number(state.camera.fov),
      preset: state.camera.preset || 'custom',
    },
  });
}

export function parseShowcaseState(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('没有可恢复的机位状态');
  const s = JSON.parse(raw);
  if (!s || typeof s !== 'object') throw new Error('机位状态格式无效');
  if (!s.clip || typeof s.clip !== 'string') throw new Error('机位状态缺少片段名');
  if (!Number.isFinite(Number(s.time))) throw new Error('机位状态时间无效');
  const cam = s.camera;
  if (
    !cam ||
    !Array.isArray(cam.position) ||
    cam.position.length !== 3 ||
    cam.position.some((v) => !Number.isFinite(Number(v))) ||
    !Array.isArray(cam.target) ||
    cam.target.length !== 3 ||
    cam.target.some((v) => !Number.isFinite(Number(v))) ||
    !Number.isFinite(Number(cam.fov))
  ) {
    throw new Error('机位状态相机参数无效');
  }
  return {
    clip: s.clip,
    time: Math.max(0, Number(s.time)),
    paused: s.paused !== false,
    camera: {
      position: cam.position.map(Number),
      target: cam.target.map(Number),
      fov: Number(cam.fov),
      preset: cam.preset || 'custom',
    },
  };
}
