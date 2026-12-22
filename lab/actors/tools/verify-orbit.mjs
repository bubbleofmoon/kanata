/**
 * 核对 Almighty Orbit MIT 测试样例（需本地提供该文件，不联网下载）。
 * 用法: node lab/actors/tools/verify-orbit.mjs <orbit.glb>
 * 期望：112,728 字节，SHA-256 4b8e774c...，首套蒙皮 9 关节，片段 Idle 与 Wave，无外部资源。
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { describeGlb, validateGlbStructure } from './lib/glb.mjs';

const EXPECT = {
  bytes: 112728,
  sha256: '4b8e774c2a8d9c415b08be881a484f3fb62b9dd3109198a1e816807470434c55',
  joints: 9,
  clips: ['Idle', 'Wave'],
};
export function verifyOrbitBytes(bytes, file = 'orbit.glb') {
  const desc = describeGlb(bytes, file);
  const structure = validateGlbStructure(bytes);
  const checks = {
    bytes: bytes.length === EXPECT.bytes,
    sha256: desc.sha256 === EXPECT.sha256,
    joints: desc.skins.length === 1 && desc.skins[0].joints === EXPECT.joints,
    clipsIdleWave:
      desc.animationNames.includes('Idle') && desc.animationNames.includes('Wave'),
    noExternalUris: desc.externalUris.length === 0,
    noRequiredExtensions: desc.extensionsRequired.length === 0,
    structure: structure.ok,
  };
  return {
    file,
    expected: EXPECT,
    actual: {
      bytes: bytes.length,
      sha256: desc.sha256,
      skins: desc.skins,
      animationNames: desc.animationNames,
      externalUris: desc.externalUris,
      extensionsUsed: desc.extensionsUsed,
      extensionsRequired: desc.extensionsRequired,
      structure,
    },
    checks,
    pass: Object.values(checks).every(Boolean),
    notice:
      'Almighty Orbit by founden-bot: https://github.com/founden-bot/almighty-orbit-threejs commit 5551c78635c0f3703109cfeb42fc88346da70e80, MIT. 核对许可文本须随样例保留。',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) {
    console.error('用法: node lab/actors/tools/verify-orbit.mjs <orbit.glb>');
    process.exit(2);
  }
  const bytes = await readFile(file);
  const report = verifyOrbitBytes(bytes, file);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.pass ? 0 : 1);
}
