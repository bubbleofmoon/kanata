/**
 * 生成 #67 所需的异常测试件：损坏文件、缺少外部资源、缺少 Draco 解码器。
 * 均为小体积合成夹具，放在 dist/fixtures，不在版本库存放二进制大文件。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlb } from './lib/glb.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist', 'fixtures');
await mkdir(OUT, { recursive: true });

// 1) 损坏/截断文件
await writeFile(join(OUT, 'corrupt.glb'), Buffer.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]));

// 2) 引用缺失外部资源
const missingResourceJson = {
  asset: { version: '2.0', generator: 'KANATA lab bad fixture' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: 'MissingBox', mesh: 0 }],
  meshes: [
    {
      name: 'MissingBox',
      primitives: [
        {
          attributes: { POSITION: 0 },
          material: 0,
        },
      ],
    },
  ],
  materials: [{ name: 'MissingMat', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
  textures: [{ source: 0 }],
  images: [{ uri: 'textures/missing-face.png' }],
  buffers: [{ uri: 'buffers/missing-mesh.bin', byteLength: 36 }],
  accessors: [
    {
      bufferView: 0,
      componentType: 5126,
      count: 3,
      type: 'VEC3',
      min: [0, 0, 0],
      max: [1, 1, 1],
    },
  ],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
};
// 此夹具故意不提供 BIN 区块；查看器应在外部资源检查阶段给出可理解提示
await writeFile(join(OUT, 'missing-resource.glb'), packGlb(missingResourceJson, Buffer.alloc(0)));

// 3) 缺少 Draco 解码器（必需扩展）
const dracoJson = {
  asset: { version: '2.0', generator: 'KANATA lab bad fixture' },
  extensionsUsed: ['KHR_draco_mesh_compression'],
  extensionsRequired: ['KHR_draco_mesh_compression'],
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: 'DracoBox', mesh: 0 }],
  meshes: [
    {
      name: 'DracoBox',
      primitives: [
        {
          attributes: { POSITION: 0 },
          extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } },
        },
      ],
    },
  ],
  accessors: [
    { componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] },
  ],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  buffers: [{ byteLength: 36 }],
};
await writeFile(join(OUT, 'unsupported-draco.glb'), packGlb(dracoJson, Buffer.alloc(36)));
console.log('Bad fixtures written:', ['corrupt.glb', 'missing-resource.glb', 'unsupported-draco.glb'].join(', '));
