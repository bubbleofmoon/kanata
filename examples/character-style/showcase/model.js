import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { createVRMAnimationClip, VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';

async function parseBinary(file, isMotion = false) {
  if (!/\.(glb|vrm|vrma)$/i.test(file.name)) throw Error('请选择内嵌贴图的 GLB、VRM 或 VRMA 文件。');
  if (file.size > 200 * 1024 * 1024) throw Error('单个文件最大 200 MB，请先精简模型或贴图。');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 24) throw Error('文件不完整，请检查后重新选择。');
  const head = new DataView(bytes);
  if (head.getUint32(0, true) !== 0x46546c67 || head.getUint32(4, true) !== 2)
    throw Error('需要 glTF 2.0 格式的二进制文件。');
  const len = head.getUint32(12, true);
  if (len + 20 > bytes.byteLength || head.getUint32(8, true) !== bytes.byteLength)
    throw Error('文件未完整保存，请重新导出。');
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, len)));
  if ([...(meta.images || []), ...(meta.buffers || [])].some((src) => src.uri && !/^data:/i.test(src.uri)))
    throw Error('模型引用了外部文件，请把贴图与数据一并嵌入。');
  if ([...(meta.extensionsRequired || [])].some((k) => /draco|meshopt|basisu/i.test(k)))
    throw Error('请导出不带 Draco、Meshopt 或 KTX2 压缩的版本。');
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data|blob):/i.test(url)) throw Error('仅允许本地内嵌素材。');
    return url;
  });
  const loader = new GLTFLoader(manager);
  if (isMotion) loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  else if (meta.extensions?.VRMC_vrm || meta.extensions?.VRM)
    loader.register((parser) => new VRMLoaderPlugin(parser));
  return loader.parseAsync(bytes, '');
}

export async function loadLocal(file) {
  if (/\.vrma$/i.test(file.name)) throw Error('动作需要搭配角色，请先导入带骨架的 VRM。');
  const gltf = await parseBinary(file);
  const root = new T.Group(),
    model = gltf.scene,
    vrm = gltf.userData.vrm;
  if (!model) throw Error('文件没有主场景。');
  if (vrm) VRMUtils.rotateVRM0(vrm);
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model, true);
  const y = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(y) || y < 1e-7) throw Error('模型没有可见的立体几何。');
  const scale =
    1.887 / Math.max(y, (bounds.max.x - bounds.min.x) * 0.47, (bounds.max.z - bounds.min.z) * 0.47);
  const center = bounds.getCenter(new T.Vector3());
  const mount = new T.Group();
  mount.add(model);
  mount.scale.setScalar(scale);
  mount.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  root.add(mount);
  const nodes = [];
  model.traverse((o) => {
    if (o.isLight || o.isCamera) o.visible = false;
    if (!o.isMesh) return;
    o.castShadow = o.userData.kanataCastShadow !== false;
    o.receiveShadow = o.userData.kanataReceiveShadow !== false;
    o.userData.drape = null;
    o.userData.preserveTop = false;
    const label = (o.name || o.material?.name || '网格 ' + (nodes.length + 1)).trim().slice(0, 100);
    o.userData.stretch = label;
    nodes.push(o);
  });
  if (!nodes.length) throw Error('模型中没有可见的网格。');
  const clips = gltf.animations.filter((c) => c.tracks.length > 0 && c.duration > 0);
  const embedded = clips.length;
  const mixer = new T.AnimationMixer(model);
  const actions = clips.map((c, i) => c.name?.trim() || '动作 ' + (i + 1));
  if (vrm || !actions.length) {
    actions.push(vrm ? '自然站姿' : '原始姿态');
    clips.push(null);
  }
  let current = -1;
  const move = (key, x, y, z) => {
    const bone = vrm.humanoid.getNormalizedBoneNode(key);
    if (bone) bone.rotation.set(x, y, z);
  };
  function pose(dt, t, n, air, animDt = dt) {
    if (current !== n) {
      mixer.stopAllAction();
      if (vrm) {
        vrm.humanoid.resetNormalizedPose();
        vrm.humanoid.resetRawPose();
        vrm.humanoid.autoUpdateHumanBones = n >= embedded;
      }
      if (clips[n]) mixer.clipAction(clips[n]).reset().play();
      current = n;
    }
    if (vrm && !clips[n]) {
      move('leftUpperArm', 0, 0, -1.215);
      move('rightUpperArm', 0, 0, 1.215);
      move('leftLowerArm', 0, -0.17, 0.071);
      move('rightLowerArm', 0, 0.17, -0.071);
      move('head', 0.017 * Math.sin(t * 1.32), 0.078 * Math.cos(t * 0.87), 0.022 * Math.sin(t));
      move('spine', 0.014 * Math.sin(t * 2.9), 0, 0.013 * Math.cos(t));
      vrm.expressionManager?.setValue('blink', Math.max(0, 1 - Math.abs((t % 3.941) - 0.17) * 11));
    }
    if (clips[n]) mixer.update(animDt);
    if (vrm) vrm.update(Math.min(animDt, 0.04));
  }
  async function addMotion(motion) {
    if (!vrm) throw Error('请先选择一个 VRM 人形模型，再添加 VRMA 动作。');
    const parsed = await parseBinary(motion, true);
    const animation = parsed.userData.vrmAnimations?.[0];
    if (!animation) throw Error('没有可用的 VRM 动作，请检查文件。');
    const clip = createVRMAnimationClip(animation, vrm);
    if (!clip.validate() || !clip.tracks.length) throw Error('动作轨道无效，原动作保持不变。');
    clip.name = motion.name.replace(/\.vrma$/i, '');
    const existing = clips.findIndex((c, i) => i > embedded && c?.name === clip.name);
    if (existing >= 0) {
      if (current === existing) {
        mixer.stopAllAction();
        current = -1;
      }
      mixer.uncacheClip(clips[existing]);
      clips[existing] = clip;
      return existing;
    }
    clips.push(clip);
    actions.push(clip.name);
    return actions.length - 1;
  }
  return {
    root,
    model,
    head: vrm?.humanoid?.getRawBoneNode('head'),
    pose,
    seek(seconds, index) {
      pose(0,seconds,index,0,0);
      if (clips[index]) mixer.setTime(seconds);
      if (vrm) vrm.update(0);
    },
    actions,
    nodes,
    isVrm: !!vrm,
    cloth: [],
    addMotion,
    title: file.name.replace(/\.(glb|vrm)$/i, ''),
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      const owned = new Set();
      for (const o of nodes) {
        owned.add(o.geometry);
        if (o.skeleton) owned.add(o.skeleton);
        for (const m of [o.material].flat()) {
          for (const v of Object.values(m)) if (v?.isTexture) owned.add(v);
          owned.add(m);
        }
      }
      for (const resource of owned) {
        if (resource.isTexture) resource.image?.close?.();
        resource.dispose?.();
      }
    },
  };
}
