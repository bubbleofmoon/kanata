// 浏览器验收，可在显卡机复测。
// 覆盖：断网读回、白模/标准材质/模板原地切换、模式/季节/道具/天气、校正副本、缺模板回退、分块两块预载。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRoot, loadPlaywright } from '../src/node/deps.mjs';
import { writeJson } from '../src/node/util.mjs';

const results = { schema: 'kanata.browser-suite/1', startedAt: new Date().toISOString(), cases: {}, ok: false };
const fail = (msg) => {
  throw new Error(msg);
};
const assert = (c, m) => {
  if (!c) fail(m);
};

async function openPage(browser, relPath, query = '?test&still&clean') {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true, reducedMotion: 'reduce' });
  const errors = [];
  const requests = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console:' + m.text());
  });
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(pathToFileURL(join(projectRoot, relPath)).href + query);
  await page.waitForFunction(() => typeof window.demo?.info === 'function', null, { timeout: 30000 })
    .catch(err => { throw new Error(relPath+' '+(errors.join(' | ')||err.message)); });
  return { page, errors, requests };
}

let browser;
try {
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  const browserVersion = browser.version();

  // 1) 两张图离线读回与属性核对
  for (const mapId of ['kamakura', 'drawn']) {
    const { page, errors, requests } = await openPage(browser, `dist/${mapId}/index.html`);
    const snap = await page.evaluate(() => window.demo.snapshot());
    const external = requests.filter((u) => /^https?:/i.test(u));
    assert(external.length === 0, mapId + ' 出现外部网络请求：' + external.join(','));
    assert(errors.length === 0, mapId + ' 控制台错误：' + errors.join(';'));
    assert(snap.baseMeshCount > 0 && snap.baseMeshesByLogicalId >= (mapId === 'drawn' ? 1 : 70), mapId + ' 逻辑对象回读不足');
    const firstId = snap.info.baseObjectIds.find((id) => id.startsWith('building:'));
    const inspected = await page.evaluate((id) => window.demo.inspectObject(id), firstId);
    assert(inspected && inspected.meshes.every((m) => m.attributes.normal && m.attributes.uv && m.attributes.color), mapId + ' 建筑属性回读缺失');
    // 原地切换白模/标准/模板：几何与相机不变
    const before = await page.evaluate(() => window.demo.info());
    const styles = {};
    for (const st of ['white', 'standard', 'toon']) {
      const info = await page.evaluate((s) => window.demo.setStyle(s), st);
      assert(
        info.baseMeshCount === before.baseMeshCount &&
          (await page.evaluate(() => window.demo.snapshot().baseGeometryDigest)) === snap.baseGeometryDigest &&
          JSON.stringify(info.eye) === JSON.stringify(before.eye) &&
          Math.abs(info.fov - before.fov) < 1e-9,
        mapId + ' 切换画风改变了几何或相机：' + st
      );
      assert(info.baseObjectIds.length === before.baseObjectIds.length, mapId + ' 切换画风改变了对象数量');
      styles[st] = { style: info.style, outlineCount: info.outlineCount, fog: (await page.evaluate(() => window.demo.snapshot())).fog };
    }
    const restored = await page.evaluate(() => window.demo.setStyle('toon'));
    assert(restored.style === 'toon' || restored.fallback, mapId + ' 重新套用模板失败');
    // 模式/季节四组合 + 道具/天气撤销
    const combos = {};
    for (const mode of ['restoration', 'free']) {
      for (const season of ['spring', 'summer']) {
        const info = await page.evaluate(([m, s]) => window.demo.setState({ mode: m, season: s }), [mode, season]);
        combos[`${mode}-${season}`] = { dressing: info.dressing, weather: info.weather };
        const snap2 = await page.evaluate(() => window.demo.snapshot());
        assert(snap2.baseGeometryDigest === snap.baseGeometryDigest, mapId + ' 切换布景改变了基础几何');
        assert(JSON.stringify(snap2.info.eye) === JSON.stringify(before.eye), mapId + ' 切换布景改变了相机');
      }
    }
    if (mapId === 'drawn') {
      const allNames = Object.values(combos).flatMap((c) => c.dressing.items.map((i) => i.id));
      assert(combos['restoration-spring'].dressing.plantGroups === 0 && combos['restoration-summer'].dressing.plantGroups === 0, '内陆还原模式不应有植株');
      assert(combos['free-spring'].dressing.petalNodes > 0 && combos['free-summer'].dressing.petalNodes === 0, '内陆春樱落瓣未随季节退出');
      assert(combos['free-summer'].dressing.bloomShadows > 0, '内陆夏季绣球投影缺失');
      assert(combos['free-spring'].dressing.propNodes === 0 && combos['free-summer'].dressing.propNodes === 0, '内陆图出现招牌');
    } else {
      assert(combos['free-spring'].dressing.petalNodes > 0 && combos['free-summer'].dressing.petalNodes === 0, '海边春樱落瓣未随季节退出');
      const propsBefore = combos['free-summer'].dressing.propNodes;
      const propId = 'kamakura-prop-sign-01';
      const off = await page.evaluate((id) => window.demo.setDesignItem(id, false), propId);
      assert(off.dressing.propNodes === propsBefore - 1, '撤销招牌道具失败');
      const on = await page.evaluate((id) => window.demo.setDesignItem(id, true), propId);
      assert(on.dressing.propNodes === propsBefore, '恢复招牌道具失败');
      const mist = await page.evaluate(() => window.demo.setWeather('mist'));
      assert(mist.dressing.weatherNodes > 0, '天气指定未生效');
      const clear = await page.evaluate(() => window.demo.setWeather('breeze'));
      assert(clear.dressing.weatherNodes === 0, '天气撤销后残留');
    }
    results.cases[mapId] = {
      browserVersion,
      requests,
      externalRequests: external.length,
      errors,
      snapshot: { baseMeshCount: snap.baseMeshCount, baseObjectIds: snap.info.baseObjectIds.length, baseGeometryDigest: snap.baseGeometryDigest },
      styles,
      combos,
      inspectedBuilding: { id: firstId, meshes: inspected.meshes.length },
    };
    await page.close();
  }

  // 2) 校正副本与撤销读回
  {
    const corrScene = JSON.parse(await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/scene.json'), 'utf8'));
    const cleanScene = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura/scene.json'), 'utf8'));
    const targetId = 'facade:' + corrScene.corrections.applied[0].target.moduleId;
    const { page } = await openPage(browser, 'dist/corrected-b3b/kamakura/index.html');
    const corr = await page.evaluate((id) => window.demo.inspectObject(id), targetId);
    assert(corr?.meta?.extras?.correctionId === corrScene.corrections.applied[0].correctionId || corr?.meta?.extras?.source?.startsWith('correction:'), '网页校正部位回读失败');
    await page.evaluate(() => window.demo.setStyle('white'));
    const corrWhite = await page.evaluate((id) => window.demo.inspectObject(id), targetId);
    assert(corrWhite && corrWhite.meshes.length === corr.meshes.length, '白模下校正部位不一致');
    await page.close();
    const { page: cleanPage } = await openPage(browser, 'dist/kamakura/index.html');
    const cleanInspect = await cleanPage.evaluate((id) => window.demo.inspectObject(id), targetId);
    assert(
      cleanInspect && !cleanInspect.meta?.extras?.correctionId && cleanInspect.meta?.extras?.source === 'facade-rule',
      '干净初稿网页不应存在校正标识'
    );
    await cleanPage.close();
    results.cases.correctionCopy = { targetId, browser: 'ok', cleanCopyHasNoCorrection: true };
  }

  // 3) 缺模板/缺贴图回退
  {
    const { page, errors } = await openPage(browser, 'dist/fallback/kamakura/index.html');
    const info = await page.evaluate(() => window.demo.info());
    assert(info.fallback === true && info.style === 'standard', '缺模板副本未退回标准材质');
    assert(errors.length === 0, '回退样本有未捕获错误');
    await page.screenshot({ path: join(projectRoot, 'test-results/fallback-standard.png') });
    results.cases.fallback = { fallback: info.fallback, reason: info.fallbackReason, style: info.style, errors };
    await page.close();
  }

  // 4) 分块两块预载
  {
    const { page, errors } = await openPage(browser, 'dist/drawn/chunks/index.html','?test&still&clean&mode=free&season=summer');
    const info = await page.evaluate(() => window.demo.info());
    assert(info.baseMeshCount > 0, '分块查看器未载入两块几何');
    // 沿路线从边界一侧走到另一侧：53–63 类比，使用当前路线 53→63 不存在则取中点附近。
    const len = info.route.length;
    const mid = len * 0.45;
    const posA = await page.evaluate((m) => window.demo.pose(m, 4.6, 175, -0.09, 0, 0, 0, 1), mid - 2);
    const posB = await page.evaluate((m) => window.demo.pose(m, 6.6, 355, -0.09, 0, 0, 0, 1), mid + 2);
    assert(posA.m !== posB.m && errors.length === 0, '分块查看器行走/回望失败');
    const hWhole = await page.evaluate(() => window.demo.raycastHeight(27, -10));
    results.cases.chunks = { routeLength: len, boundarySample: hWhole, errors, browser: 'ok' };
    await page.close();
  }
  results.ok = true;
} catch (err) {
  results.ok = false;
  results.error = { name: err?.name || 'Error', message: String(err?.message || err) };
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  results.finishedAt = new Date().toISOString();
  await mkdir(join(projectRoot, 'test-results'), { recursive: true });
  await writeJson(join(projectRoot, 'test-results/browser-suite.json'), results);
  console.log(JSON.stringify(results.ok ? { ok: true, cases: Object.keys(results.cases) } : { ok: false, error: results.error }, null, 2));
}
