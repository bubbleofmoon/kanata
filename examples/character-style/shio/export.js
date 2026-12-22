import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { shio } from './shio.js';

// Run the same pose solver as the preview, in an isolated bind-pose rig. No shader
// override, lights, ground plane, view state or externally imported assets enter the GLB.
function record(actor, index, expression, title) {
  const times = [],
    channels = [];
  for (const bone of actor.rig.bones) {
    channels.push([bone, 'quaternion', T.QuaternionKeyframeTrack, []]);
    if (bone.name.startsWith('Eye')) channels.push([bone, 'position', T.VectorKeyframeTrack, []]);
  }
  for (const part of actor.rig.parts.values()) {
    if (part.morphTargetInfluences) channels.push([part, 'morphTargetInfluences', T.NumberKeyframeTrack, []]);
  }
  actor.setExpression(expression);
  for (let frame = 0; frame <= 192; frame++) {
    const t = frame / 24;
    times.push(t);
    actor.pose(1 / 24, t, index);
    for (const [node, key, , values] of channels) values.push(...(node[key].toArray?.() ?? node[key]));
  }
  const tracks = channels.map(([node, key, Track, values]) =>
    new Track(node.name + '.' + key, times, values).optimize()
  );
  return new T.AnimationClip(title, 8, tracks);
}

export async function shioGLB() {
  const actor = shio();
  const animations = [
    record(actor, 0, 'soft', '海风'),
    record(actor, 1, 'soft', '招手'),
    record(actor, 2, 'soft', '望远'),
    record(actor, 0, 'happy', '微笑'),
    record(actor, 0, 'wink', '眨眼'),
    record(actor, 0, 'rest', '闭目'),
  ];
  // A viewer without autoplay should also see the relaxed, dressed pose.
  actor.setExpression('soft');
  actor.pose(0, 0, 0);
  for (const part of actor.rig.parts.values()) {
    if (!part.material.map) part.geometry.deleteAttribute('uv');
  }
  actor.root.userData = {
    title: '汐 · Shio',
    designer: 'KANATA',
    role: 'Coastal cartographer',
    units: 'metres',
    age: 24,
  };
  actor.root.updateMatrixWorld(true);
  const exporter = new GLTFExporter();
  exporter.register((writer) => {
    // All sections share the same rig and identical bind matrix.
    const exportSkin = writer.processSkin.bind(writer);
    const skins = new Map();
    writer.processSkin = (mesh) => {
      const old = skins.get(mesh.skeleton);
      if (old !== undefined) {
        writer.json.nodes[writer.nodeMap.get(mesh)].skin = old;
        return old;
      }
      const n = exportSkin(mesh);
      skins.set(mesh.skeleton, n);
      return n;
    };
    return {
      name: 'KanataAuthoring',
      afterParse() {
        writer.json.asset.copyright =
          'KANATA · 彼方 | PolyForm Noncommercial 1.0.0 | https://github.com/bubbleofmoon/kanata';
      },
    };
  });
  try {
    // Three resolves animation tracks under its first input. A common Scene root
    // lets it find both the skeleton and the sibling meshes that carry the facial keys.
    const scene = new T.Scene();
    scene.name = 'Shio';
    scene.userData = actor.root.userData;
    scene.add(...actor.root.children.slice());
    scene.updateMatrixWorld(true);
    return await exporter.parseAsync(scene, { binary: true, animations, trs: true });
  } finally {
    for (const part of actor.rig.parts.values()) {
      part.geometry.dispose();
      part.material.map?.dispose();
      part.material.dispose();
    }
  }
}
