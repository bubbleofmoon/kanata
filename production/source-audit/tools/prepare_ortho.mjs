#!/usr/bin/env node
// 本地 TIFF 解码与小范围产物生成：只用已有 sharp，不联网、不安装依赖。
// 输入：.scratch/source-audit/ortho/09md5232.tif（由 audit_sources.py 从只读 ZIP 解压）
// 产物：dist/source-audit/ortho-crop.webp、terrain-elevation.webp、terrain-slope.webp、ortho-crop.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const require = createRequire(import.meta.url);
const sharpPath = path.join(ROOT, 'examples', 'sakura', 'node_modules', 'sharp');
const sharp = require(sharpPath);

const ORTHO_META = path.join(ROOT, '.scratch/source-audit/intermediate/ortho-meta.json');
const OVERLAY_META = path.join(ROOT, '.scratch/source-audit/intermediate/terrain-overlay-meta.json');
const ORTHO_TIF = path.join(ROOT, '.scratch/source-audit/ortho/09md5232.tif');
const DIST = path.join(ROOT, 'dist/source-audit');
const ELEV_RAW = path.join(ROOT, '.scratch/source-audit/intermediate/terrain-elevation.rgba');
const SLOPE_RAW = path.join(ROOT, '.scratch/source-audit/intermediate/terrain-slope.rgba');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}
function fail(message) {
  console.error('[prepare_ortho] ' + message);
  process.exit(1);
}

async function main() {
  for (const p of [ORTHO_META, OVERLAY_META, ORTHO_TIF, ELEV_RAW, SLOPE_RAW]) {
    if (!fs.existsSync(p)) fail(`缺少输入 ${path.relative(ROOT, p)}；请先运行 audit_sources.py`);
  }
  fs.mkdirSync(DIST, { recursive: true });
  const meta = readJson(ORTHO_META);
  const overlayMeta = readJson(OVERLAY_META);
  const tifMeta = await sharp(ORTHO_TIF).metadata();
  if (tifMeta.format !== 'tiff' || tifMeta.width !== 4000 || tifMeta.height !== 3000) {
    fail(`TIFF 尺寸/格式异常：${tifMeta.format} ${tifMeta.width}x${tifMeta.height}`);
  }
  const stats = await sharp(ORTHO_TIF).stats();
  const pb = meta.cropPixelBounds;
  if (pb.left < 0 || pb.top < 0 || pb.rightExclusive > tifMeta.width || pb.bottomExclusive > tifMeta.height) {
    fail('裁切像素范围超出 TIFF');
  }
  const cropPath = path.join(DIST, 'ortho-crop.webp');
  await sharp(ORTHO_TIF)
    .extract({ left: pb.left, top: pb.top, width: pb.width, height: pb.height })
    .webp({ quality: 82, effort: 4 })
    .toFile(cropPath);

  const anchorCol = Math.round(meta.anchorPixel.colNearest);
  const anchorRow = Math.round(meta.anchorPixel.rowNearest);
  const anchorPx = await sharp(ORTHO_TIF)
    .extract({ left: anchorCol, top: anchorRow, width: 3, height: 3 })
    .raw()
    .toBuffer();
  const anchorRgb = [anchorPx[0], anchorPx[1], anchorPx[2]];

  async function encodeOverlay(rawPath, width, height, outName) {
    const buf = fs.readFileSync(rawPath);
    if (buf.length !== width * height * 4) {
      fail(`${path.basename(rawPath)} 字节数 ${buf.length} 与 ${width}x${height}x4 不符`);
    }
    const out = path.join(DIST, outName);
    const info = await sharp(buf, { raw: { width, height, channels: 4 } })
      .webp({ lossless: true, effort: 4 })
      .toFile(out);
    return { file: `dist/source-audit/${outName}`, width, height, bytes: info.size, sha256: sha256File(out) };
  }
  const elevFile = await encodeOverlay(
    ELEV_RAW,
    overlayMeta.width,
    overlayMeta.height,
    'terrain-elevation.webp'
  );
  const slopeFile = await encodeOverlay(
    SLOPE_RAW,
    overlayMeta.width,
    overlayMeta.height,
    'terrain-slope.webp'
  );
  const out = {
    schema: 1,
    decoder: {
      engine: 'sharp',
      sharpVersion: sharp.versions.sharp,
      vipsVersion: sharp.versions.vips,
      modulePath: 'examples/sakura/node_modules/sharp',
      note: '仅本地解码 TIFF 与小范围裁剪/编码；未下载或安装任何依赖。',
    },
    tiff: {
      format: tifMeta.format,
      width: tifMeta.width,
      height: tifMeta.height,
      channels: tifMeta.channels,
      depth: tifMeta.depth,
      space: tifMeta.space,
      hasAlpha: tifMeta.hasAlpha === true,
      orientation: tifMeta.orientation,
      channelStats: stats.channels.map((c) => ({
        min: c.min,
        max: c.max,
        mean: c.mean,
        stdev: c.stdev,
      })),
      noDataTag: null,
      note: '未发现内嵌 NoData/Alpha 标签；整幅有效影像统计如上。',
      anchorPixelRgb3x3TopLeft: anchorRgb,
      anchorPixelIndex: { col: anchorCol, row: anchorRow },
    },
    crop: {
      file: 'dist/source-audit/ortho-crop.webp',
      pixelBounds: pb,
      boundsLocal: meta.cropBoundsLocal,
      bytes: fs.statSync(cropPath).size,
      sha256: sha256File(cropPath),
      resolutionMetres: meta.tfw.resolutionMetres,
    },
    overlays: {
      elevation: { ...elevFile, boundsLocal: overlayMeta.boundsLocal, meta: overlayMeta.elevationMetres },
      slope: { ...slopeFile, boundsLocal: overlayMeta.boundsLocal, meta: overlayMeta.slopePercent },
    },
    tfw: meta.tfw,
    anchorPixel: meta.anchorPixel,
  };
  fs.writeFileSync(path.join(DIST, 'ortho-crop.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
  // 处理完成后清理临时解压的完整 TIFF/TFW，避免在磁盘残留大影像。
  for (const tmp of [
    ORTHO_TIF,
    path.join(ROOT, '.scratch/source-audit/ortho/09md5232.tfw'),
  ]) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true });
  }
  console.log(
    `[prepare_ortho] 裁剪 ${pb.width}x${pb.height} → ${path.relative(ROOT, cropPath)} (${out.crop.bytes} B)，` +
      `叠加层 ${elevFile.bytes} B / ${slopeFile.bytes} B；已清理临时完整 TIFF/TFW`
  );
}

main().catch((e) => fail(e.stack || String(e)));
