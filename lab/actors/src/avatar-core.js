/**
 * #52 自制角色的姿势/表情控制核心，浏览器与 Node 自动化共用。
 */
export function findBone(root, name) {
  let bone = null;
  root.traverse((o) => {
    if (o.name === name) bone = o;
  });
  return bone;
}

export function getFaceMesh(root) {
  let mesh = null;
  root.traverse((o) => {
    if (o.isMesh && o.morphTargetDictionary && ('blink' in o.morphTargetDictionary || 'happy' in o.morphTargetDictionary)) mesh = o;
  });
  return mesh;
}

export function setAvatarMorph(root, name, value) {
  const mesh = getFaceMesh(root);
  if (!mesh) return false;
  const idx = mesh.morphTargetDictionary[name];
  if (idx === undefined) return false;
  mesh.morphTargetInfluences[idx] = Math.max(0, Math.min(1, value));
  return true;
}

export function resetAvatarPose(root) {
  root.traverse((o) => {
    if (o.isBone || /^(hips|spine|chest|neck|head|left|right|hair)/.test(o.name)) {
      if (o.rotation) o.rotation.set(0, 0, 0);
    }
  });
}

function applyRelaxed(root) {
  const set = (name, x, y, z) => {
    const b = findBone(root, name);
    if (!b) throw new Error('缺少骨骼 ' + name);
    b.rotation.set(x, y, z);
  };
  set('leftUpperArm', 0, 0, -1.25);
  set('leftLowerArm', 0, -0.18, 0);
  set('rightUpperArm', 0, 0, 1.25);
  set('rightLowerArm', 0, 0.18, 0);
}

export const AVATAR_POSES = ['relaxed', 'raiseArm', 'bendElbow', 'bendKnee', 'smile', 'blink', 'smileBlink', 'tpose'];

export function applyAvatarPose(root, pose = 'relaxed') {
  resetAvatarPose(root);
  const setMorph = (n, v) => setAvatarMorph(root, n, v);
  setMorph('blink', 0);
  setMorph('happy', 0);
  if (pose === 'tpose') return pose;
  applyRelaxed(root);
  const set = (name, x, y, z) => {
    const b = findBone(root, name);
    b.rotation.set(x, y, z);
  };
  if (pose === 'raiseArm') {
    set('leftUpperArm', 0, 0, -0.12);
    set('leftLowerArm', 0, -0.25, 0);
  } else if (pose === 'bendElbow') {
    set('leftUpperArm', 0, 0, -1.25);
    set('leftLowerArm', 0, -1.5, 0);
  } else if (pose === 'bendKnee') {
    set('rightUpperLeg', -0.55, 0, 0);
    set('rightLowerLeg', 1.05, 0, 0);
    set('rightFoot', -0.5, 0, 0);
  } else if (pose === 'smile') {
    setMorph('happy', 1);
  } else if (pose === 'blink') {
    setMorph('blink', 1);
  } else if (pose === 'smileBlink') {
    setMorph('happy', 1);
    setMorph('blink', 1);
  } else if (pose !== 'relaxed') {
    throw new Error('未知姿势 ' + pose);
  }
  return pose;
}

export function setAvatarYaw(root, yawDegrees) {
  root.rotation.y = (yawDegrees * Math.PI) / 180;
}

export const AVATAR_CAMERAS = {
  front: { position: [0, 1.0, 3.15], target: [0, 0.88, 0], fov: 30 },
  side: { position: [3.15, 1.0, 0], target: [0, 0.88, 0], fov: 30 },
  back: { position: [0, 1.0, -3.15], target: [0, 0.88, 0], fov: 30 },
  threeQuarter: { position: [2.2, 1.15, 2.3], target: [0, 0.88, 0], fov: 30 },
  face: { position: [0, 1.55, 1.05], target: [0, 1.53, 0], fov: 26 },
};
