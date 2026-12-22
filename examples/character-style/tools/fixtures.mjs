import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((data) => {
      this.result = data;
      this.onloadend();
    });
  }
};
function updateGLB(raw, change) {
  const b = Buffer.from(raw);
  const length = b.readUInt32LE(12),
    data = JSON.parse(b.toString('utf8', 20, 20 + length));
  change(data);
  const rawData = Buffer.from(JSON.stringify(data));
  const size = Math.ceil(rawData.length / 4) * 4,
    json = Buffer.alloc(size, 32);
  rawData.copy(json);
  const out = Buffer.concat([b.subarray(0, 20), json, b.subarray(20 + length)]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(size, 12);
  return out;
}
export async function assets() {
  const unit = new T.Scene(),
    root = new T.Group();
  unit.add(root);
  root.name = 'Fixture';
  const bones = [];
  const bone = (name, parent, y, x = 0, z = 0) => {
    const node = new T.Bone();
    node.name = name;
    node.position.set(x, y, z);
    parent.add(node);
    bones.push(node);
    return node;
  };
  const hips = bone('hips', root, 0.87),
    spine = bone('spine', hips, 0.15),
    chest = bone('chest', spine, 0.3),
    neck = bone('neck', chest, 0.22),
    head = bone('head', neck, 0.11);
  for (const side of [-1, 1]) {
    const tag = side > 0 ? 'left' : 'right';
    const thigh = bone(tag + 'UpperLeg', hips, 0, side * 0.13);
    const shin = bone(tag + 'LowerLeg', thigh, -0.41);
    bone(tag + 'Foot', shin, -0.39, 0, 0.07);
    const arm = bone(tag + 'UpperArm', chest, 0.12, side * 0.22);
    const fore = bone(tag + 'LowerArm', arm, 0, side * 0.28);
    bone(tag + 'Hand', fore, 0, side * 0.27);
  }
  const material = new T.MeshStandardMaterial({ color: 0xe28757 });
  material.name = 'coat';
  const geo = new T.CylinderGeometry(0.4, 0.49, 1.35, 52, 48);
  geo.translate(0, 0.83, 0);
  const count = geo.attributes.position.count,
    idx = [],
    weight = [];
  for (let j = 0; j < count; j++) {
    idx.push(0, 1, 0, 0);
    weight.push(0.82, 0.18, 0, 0);
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weight, 4));
  const body = new T.SkinnedMesh(geo, material);
  body.name = 'Cloth';
  root.add(body);
  const skull = new T.Mesh(new T.SphereGeometry(0.18), new T.MeshBasicMaterial({ color: 0x4e6775 }));
  skull.name = 'Face';
  head.add(skull);
  root.updateMatrixWorld(true);
  body.bind(new T.Skeleton(bones));
  const motion = new T.AnimationClip('测试动作', 1, [
    new T.VectorKeyframeTrack('hips.position', [0, 0.5, 1], [0, 0.87, 0, 0.08, 0.92, 0, 0, 0.87, 0]),
    new T.QuaternionKeyframeTrack('head.quaternion', [0, 0.5, 1],
      [0,0,0,1, 0,Math.sin(.28),0,Math.cos(.28), 0,0,0,1]),
  ]);
  const raw = await new GLTFExporter().parseAsync(unit, { binary: true, animations: [motion] });
  const patch =
    (motion = false) =>
    (data) => {
      const humanBones = {};
      for (const b of bones) humanBones[b.name] = { node: data.nodes.findIndex((o) => o.name === b.name) };
      const ext = motion ? 'VRMC_vrm_animation' : 'VRMC_vrm';
      data.extensionsUsed = [...(data.extensionsUsed || []), ext];
      data.extensions = {
        ...(data.extensions || {}),
        [ext]: { specVersion: '1.0', humanoid: { humanBones } },
      };
      if (!motion) {
        data.animations = [];
        data.extensionsUsed.push('VRMC_materials_mtoon');
        const coat = data.materials.find(m => m.name === 'coat');
        coat.extensions = { VRMC_materials_mtoon: {
          specVersion: '1.0', shadingToonyFactor:.85, outlineWidthMode:'screenCoordinates',
          outlineWidthFactor:.003, outlineColorFactor:[.14,.08,.12],
        }};
        data.extensions[ext].meta = {
          name: 'Fixture',
          authors: ['Test'],
          licenseUrl: 'https://vrm.dev/licenses/1.0/',
        };
      }
    };
  return {
    glb: Buffer.from(raw),
    vrm: updateGLB(raw, patch()),
    vrma: updateGLB(raw, patch(true)),
    external: updateGLB(raw, (d) => {
      d.images = [{ uri: 'https://example.invalid/not-local.jpg' }];
    }),
  };
}
