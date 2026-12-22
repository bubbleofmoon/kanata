// B5a 拍摄与匿名配对脚本。
// 产出：四机位静帧（参照/初稿）、春景/白模/还原对照、两段逐帧机位片、匿名图对与独立评审空白表。
import { readFile, writeFile, mkdir, mkdtemp, copyFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { projectRoot, repoRoot, loadPlaywright, loadSharp, ffmpegPath } from '../src/node/deps.mjs';
import { parseArgs, sha256, writeJson } from '../src/node/util.mjs';

const args = parseArgs();
const freeze = JSON.parse(await readFile(join(projectRoot, 'config/freeze.json'), 'utf8'));
const outRoot = join(repoRoot, 'docs/evidence/generation/b5');
const status = { schema: 'kanata.b5-browser/1', startedAt: new Date().toISOString(), ok: false, shots: [], motion: [], pairs: [] };
let browser;
try {
  const { chromium } = await loadPlaywright();
  const sharp = loadSharp();
  browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  status.browser = 'Chrome ' + browser.version();
  await mkdir(outRoot, { recursive: true });
  await mkdir(join(outRoot, 'stills'), { recursive: true });
  await mkdir(join(outRoot, 'motion'), { recursive: true });

  const VERSIONS = {
    repaired: { label: '单窗校正副本', url: pathToFileURL(join(projectRoot, 'dist/corrected-b5b/kamakura/index.html')).href + '?test&still&clean' },
    reference: { label: '手调参照（新版镰仓样片）', url: pathToFileURL(join(repoRoot, 'examples/baselines/Kanata-Kamakura.html')).href + '?test&still&clean' },
    auto: { label: '自动初稿（未手修）', url: pathToFileURL(join(projectRoot, 'dist/kamakura/index.html')).href + '?test&still&clean' },
  };
  async function open(version) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true, reducedMotion: 'reduce' });
    const errors = [];
    const requests = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('console:' + m.text());
    });
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(VERSIONS[version].url);
    await page.waitForFunction(() => window.demo && window.demo.info, null, { timeout: 60000 });
    await page.waitForSelector('body.ready');
    await page.waitForTimeout(300);
    return { page, errors, requests };
  }
  async function prepare(page, version) {
    if (version !== 'reference') {
      await page.evaluate(() => window.demo.setState({ mode: 'free', season: 'summer', style: 'toon' }));
    }
  }
  async function pose(page, version, [m, t, az, el, season = 0, white = 0]) {
    await prepare(page, version);
    if (version !== 'reference') {
      await page.evaluate((a) => window.demo.setState({ mode: a.mode || 'free', season: a.season, style: a.style }), {
        mode: 'free',
        season: Number(season) > 0.5 ? 'spring' : 'summer',
        style: Number(white) > 0.5 ? 'white' : 'toon',
      });
      await page.evaluate((a) => window.demo.pose(...a), [m, t, az, el, 0, season, white, 1]);
    } else {
      await page.evaluate((a) => window.demo.pose(...a), [m, t, az, el, 0, season, white, 1]);
    }
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return page.evaluate((args) => {
      const [mArg, tArg, azArg, elArg] = args;
      const i = window.demo.info();
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const zoom = i.zoom ?? 1;
      const fov = i.fov ?? ((aspect < 1 ? 78 : 56) / zoom);
      const rotation = i.rotation ?? [
        i.pitch ?? elArg,
        Math.PI - ((i.bearing ?? azArg) - 180) * (Math.PI / 180),
        0,
      ];
      return {
        m: i.m ?? mArg,
        bearing: i.bearing ?? azArg,
        pitch: i.pitch ?? elArg,
        time: i.time ?? tArg,
        zoom,
        eye: i.eye,
        fov,
        rotation,
        season: i.season ?? (i.spring ? 'spring' : 'summer'),
        white: i.white ?? (i.style === 'white'),
      };
    }, [m, t, az, el]);
  }
  async function shot(page, version, name, camera) {
    const buf = await page.screenshot({ type: 'png' });
    const rel = `stills/${version}-${name}.webp`;
    await sharp(buf).webp({ quality: 88 }).toFile(join(outRoot, rel));
    const sha = sha256(buf);
    status.shots.push({ version, name, file: rel, buffer: [1440, 900], pngSha256: sha, camera });
    return join(outRoot, rel);
  }

  // 1) 四机位与附加对照
  const pages = { reference: await open('reference'), auto: await open('auto'), repaired: await open('repaired') };
  for (const version of Object.keys(pages)) {
    const { page, errors, requests } = pages[version];
    await prepare(page, version);
    for (const st of freeze.review.cameraStations) {
      const cam = await pose(page, version, [st.m, freeze.review.simTimeSeconds, st.bearingDeg, freeze.review.pitchRad, 0, 0]);
      await shot(page, version, `${st.id}-summer`, cam);
    }
    const mid = freeze.review.cameraStations.find((s) => s.id === 'middle');
    const camSpring = await pose(page, version, [mid.m, freeze.review.simTimeSeconds, mid.bearingDeg, freeze.review.pitchRad, 1, 0]);
    await shot(page, version, 'middle-spring', camSpring);
    const camWhite = await pose(page, version, [mid.m, freeze.review.simTimeSeconds, mid.bearingDeg, freeze.review.pitchRad, 0, 1]);
    await shot(page, version, 'middle-white', camWhite);
    if (version === 'auto') {
      await page.evaluate(() => window.demo.setState({ mode: 'restoration', season: 'summer', style: 'toon' }));
      await page.evaluate((a) => window.demo.pose(...a), [mid.m, freeze.review.simTimeSeconds, mid.bearingDeg, freeze.review.pitchRad, 0, 0, 0, 1]);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const camRest = await page.evaluate(() => window.demo.info());
      await shot(page, 'auto', 'middle-restoration-summer', { m: camRest.m, bearing: camRest.bearing, pitch: camRest.pitch, time: camRest.time, zoom: camRest.zoom, eye: camRest.eye, fov: camRest.fov, rotation: camRest.rotation });
    }
    status[version] = { errors, requests: requests.filter((u) => /^https?:/i.test(u)), cameraStations: freeze.review.cameraStations };
    if(errors.length || status[version].requests.length) throw Error(version+': '+JSON.stringify(status[version]));
  }
  status.cameraChecks = [];
  for (const station of freeze.review.cameraStations) {
    const pair = status.shots.filter(s=>s.name===station.id+'-summer');
    if(pair.length !== 3) throw Error('固定机位画面不足');
    const ref=pair[0].camera;
    for(const p of pair) {
      const c=p.camera;
      const distance=Math.hypot(c.eye[0]-ref.eye[0],c.eye[2]-ref.eye[2]);
      const height=Math.abs(c.eye[1]-ref.eye[1]);
      const same=distance<=.01 && height<=.01 && Math.abs(c.time-ref.time)<.001 &&
        Math.abs(c.pitch-ref.pitch)<.0001 && Math.abs(c.bearing-ref.bearing)<.001 && Math.abs(c.fov-ref.fov)<.001;
      status.cameraChecks.push({station:station.id,version:p.version,distance,height,same});
      if(!same) throw Error('机位偏差 '+JSON.stringify(status.cameraChecks.at(-1)));
    }
  }
  await writeJson(join(outRoot, 'camera-clock-record.json'), {
    schema: 'kanata.b5-camera-clock/1',
    viewport: [1440, 900],
    dpr: 1,
    eyeHeightMetres: 1.64,
    verticalFovDeg: 56,
    pitchRad: -0.09,
    zoom: 1,
    simTimeSeconds: 4.6,
    note: '逐张记录实际相机位置、朝向、视场与模拟时刻；静帧由浏览器原样截取，未裁掉缺失景物。',
    shots: status.shots,
  });

  // 2) 匿名配对与独立评审空白表
  const cropStations = freeze.review.cameraStations.map((s) => s.id);
  const rngSeed = 20261220;
  let state = rngSeed;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const keyRows = [];
  for (let i = 0; i < cropStations.length; i++) {
    const station = cropStations[i];
    const leftFirst = rand() < 0.5;
    const refFile = `stills/reference-${station}-summer.webp`;
    const autoFile = `stills/auto-${station}-summer.webp`;
    const leftVal = leftFirst ? 'reference' : 'auto';
    const rightVal = leftFirst ? 'auto' : 'reference';
    const pairId = `pair-${String(i + 1).padStart(2, '0')}`;
    await copyFile(join(outRoot, leftFirst ? refFile : autoFile), join(outRoot, 'stills', `${pairId}-L.webp`));
    await copyFile(join(outRoot, leftFirst ? autoFile : refFile), join(outRoot, 'stills', `${pairId}-R.webp`));
    keyRows.push({ pairId, station, left: leftVal, right: rightVal, leftFile: `stills/${pairId}-L.webp`, rightFile: `stills/${pairId}-R.webp` });
    status.pairs.push({ pairId, station });
  }
  await writeJson(join(outRoot, 'pairing-key.json'), {
    schema: 'kanata.b5-pairing-key/1',
    roundId: freeze.roundId,
    note: '保管人对照表；揭盲前不交给评审。左右由固定种子随机。',
    pairs: keyRows,
  });
  const scoreSheet = [
    '# B5a 匿名评审空白表',
    '',
    '评审前请确认：视口 1440×900、DPR 1、眼高 1.64 m、垂直视场角 56°、俯仰 −0.09 rad、缩放 1、模拟时间 4.6 s；两图同设备同浏览器同画质。',
    '',
    '每格填 0 缺失 / 1 部分成立 / 2 成立，附位置、帧号或时间和理由。双方均缺失要说明。未采集填未测。',
    '',
    '| 评审编号 ____ | 左 | 右 | 证据帧、缺失或穿插 |',
    '|---|---|---|---|',
    '| 布局与远景（坡顶、坡势、支路、道口、海平线） |  |  |  |',
    '| 近景与视差（窗框遮住窗后层次、枝叶/墙脚连续视差） |  |  |  |',
    '| 回望与定位（电杆墙角定位、售货机一带前后层次） |  |  |  |',
    '| 过车遮挡（栏杆、车窗、海依次遮挡，车尾离开后恢复） |  |  |  |',
    '',
    '自绘内陆图仅用于复用验证，不与日坂比较美术高低；春景、白模、还原模式另列。',
  ].join('\n');
  await writeFile(join(outRoot, 'score-sheet.md'), scoreSheet + '\n', 'utf8');

  // 3) 逐帧运动片：53→63 米走近/回望 + 终点 4.6→21 秒过车
  await mkdir(join(projectRoot, '.scratch'), {recursive:true});
  const frameDir = await mkdtemp(join(projectRoot, '.scratch/b5-frames-'));
  const routeLen = freeze.review.cameraStations.at(-1).m;
  async function captureClip(version, kind) {
    const { page } = pages[version];
    const duration = kind === 'walk' ? 14 : freeze.review.motion.trainTimeTo - freeze.review.motion.trainTimeFrom;
    const step = freeze.review.motion.sampleStepSeconds;
    const frames = Math.round(duration / step) + 1;
    const dir = join(frameDir, `${version}-${kind}`);
    await mkdir(dir, { recursive: true });
    const records = [];
    for (let i = 0; i < frames; i++) {
      const t = Math.min(duration, i * step);
      let m, bearing, simTime;
      if (kind === 'walk') {
        const mo = freeze.review.motion;
        simTime = freeze.review.simTimeSeconds + t;
        if (t < 5) {
          m = mo.walkFromM + ((mo.walkToM - mo.walkFromM) * t) / 5;
          bearing = 175;
        } else if (t < 7) {
          m = mo.walkToM;
          bearing = 175 + (mo.lookBackDeg - 175) * ((t - 5) / 2);
        } else if (t < 12) {
          m = mo.walkToM - ((mo.walkToM - mo.walkFromM) * (t - 7)) / 5;
          bearing = mo.lookBackDeg;
        } else {
          m = mo.walkFromM;
          bearing = mo.lookBackDeg;
        }
      } else {
        m = routeLen;
        bearing = 175;
        simTime = freeze.review.motion.trainTimeFrom + t;
      }
      const cam = await pose(page, version, [m, simTime, bearing, freeze.review.pitchRad, 0, 0]);
      const png = await page.screenshot({ type: 'png' });
      const framePath = join(dir, `f${String(i).padStart(4, '0')}.png`);
      await writeFile(framePath, png);
      records.push({ frame: i, simulatedSeconds: t, m: cam.m, bearing: cam.bearing, time: cam.time, eye: cam.eye });
    }
    const mp4 = join(outRoot, 'motion', `${version}-${kind}.mp4`);
    const ff = spawnSync(ffmpegPath(), ['-y', '-framerate', String(1 / step), '-i', join(dir, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', mp4], { stdio: 'ignore' });
    const frameMeta = join(outRoot, 'motion', `${version}-${kind}-frames.json`);
    await writeJson(frameMeta, { version, kind, stepSeconds: step, frames: records });
    const entry = {
      version,
      kind,
      frames: records.length,
      stepSeconds: step,
      video: ff.status === 0 ? `motion/${version}-${kind}.mp4` : null,
      videoBytes: ff.status === 0 ? (await readFile(mp4)).length : null,
      frameMetadata: `motion/${version}-${kind}-frames.json`,
      ffmpegExit: ff.status,
      note: '逐帧机位与时刻见 frameMetadata；两版同时间步，不裁掉缺失景物。',
    };
    status.motion.push(entry);
    if (ff.status !== 0) throw Error('视频编码失败，保留原始帧。');
    for (let i=0;i<frames;i++) await unlink(join(dir,'f'+String(i).padStart(4,'0')+'.png'));
    await rmdir(dir);
  }
  for (const version of Object.keys(pages)) {
    await captureClip(version, 'walk');
    await captureClip(version, 'train');
  }
  await rmdir(frameDir);
  for (const v of Object.values(pages)) {
    if(v.errors.length || v.requests.some(u=>/^https?:/i.test(u))) throw Error('捕获期间有额外请求或错误');
    await v.page.close();
  }
  status.ok = true;
} catch (err) {
  status.ok = false;
  status.status = 'blocked';
  status.error = { name: err?.name || 'Error', code: err?.code || null, message: String(err?.message || err).slice(0, 1500) };
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  status.finishedAt = new Date().toISOString();
  await mkdir(join(projectRoot, 'test-results'), { recursive: true });
  await writeJson(join(projectRoot, 'test-results/b5-browser.json'), status);
  if (status.ok) await writeJson(join(outRoot, 'capture-summary.json'), status);
  console.log(JSON.stringify({ ok: status.ok, error: status.error || null, shots: status.shots.length, motion: status.motion.length }, null, 2));
}
