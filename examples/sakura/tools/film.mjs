import { chromium } from 'playwright-core';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import sharp from 'sharp';
import { duration, shots } from '../src/tour.js';
const draft = process.argv.includes('--draft');
const root = 'test-results';
const fps = 30;
const video = 'dist/Sakurazawa.mp4',
  audio = root + '/ambient.f32';
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
let proc;
try {
  await mkdir(root, { recursive: true });
  const page = await browser.newPage({ viewport: { width: draft ? 768 : 1920, height: draft ? 432 : 1080 } });
  page.on('pageerror', (e) => console.error(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text());
  });
  await page.goto(pathToFileURL(resolve('dist/Sakurazawa.html')).href + '?test&still&clean');
  await page.waitForFunction(() => window.walkthrough != null, null, { timeout: 18000 });
  const capture = async (t) => Buffer.from(await page.evaluate((t) => window.walkthrough.jpeg(t), t), 'base64');
  if (draft) {
    const rows = [];
    for (let j = 0; j < shots.length; j++) {
      const start = shots[j][0],
        end = shots[j + 1]?.[0] ?? duration;
      for (let i = 0; i < 3; i++) {
        const t = start + (end - start) * [0.003, 0.5, 0.993][i];
        const frame = await capture(t);
        const input = await sharp(frame).resize(342, 192).png().toBuffer();
        rows.push({ input, top: j * 194, left: i * 344 });
      }
    }
    await sharp({ create: { width: 1030, height: 194 * shots.length, channels: 3, background: '#172533' } })
      .composite(rows)
      .jpeg({ quality: 91 })
      .toFile(root + '/tour.jpg');
  } else {
    const sound = await page.evaluate(() => window.walkthrough.soundtrack());
    await writeFile(audio, Buffer.from(sound, 'base64'));
    proc = spawn(
      ffmpeg.path,
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-f',
        'f32le',
        '-ar',
        '44100',
        '-ac',
        '1',
        '-i',
        audio,
        '-vf',
        'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-vcodec',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '17',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-acodec',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        video,
      ],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] }
    );
    const ended = once(proc, 'exit');
    const count = Math.round(duration * fps);
    for (let j = 0; j < count; j++) {
      const frame = await capture(j / fps);
      if (!proc.stdin.write(frame)) await once(proc.stdin, 'drain');
      if (j % 180 === 0) console.log('Encoded ' + j + '/' + count + ' frames');
    }
    proc.stdin.end();
    const [code] = await ended;
    if (code !== 0) throw Error('ffmpeg exit code ' + code);
    console.log('Wrote ' + video);
    const compact = 'dist/Sakurazawa-tour.mp4';
    const encode = spawn(
      ffmpeg.path,
      [
        '-v',
        'error',
        '-y',
        '-i',
        video,
        '-f',
        'f32le',
        '-ar',
        '44100',
        '-ac',
        '1',
        '-i',
        audio,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-af',
        'volume=9dB',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '21',
        '-maxrate',
        '8800k',
        '-bufsize',
        '16000k',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        compact,
      ],
      { windowsHide: true, stdio: 'inherit' }
    );
    const [exit] = await once(encode, 'exit');
    if (exit !== 0) throw Error('Preview encoding failed (' + exit + ')');
    console.log('Wrote ' + compact);
  }
} finally {
  proc?.stdin?.end();
  await browser.close();
}
