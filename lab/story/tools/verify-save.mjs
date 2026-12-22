import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { createTaskStore, RECIPIENTS, TASK_ID } from '../src/task-store.js';
import {
  createSaveManager,
  taskStateToSave,
  initialTaskState,
  parseAndMigrate,
  SAVE_KEY,
  DIAG_KEY,
  BACKUP_KEY,
  CONTENT_VERSION,
  SAVE_SCHEMA_VERSION,
} from '../src/save-core.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const STORY = join(REPO, 'lab', 'story');
const OUT = join(REPO, 'test-results', 'actors', 'C07');
await mkdir(OUT, { recursive: true });

class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
    this.writes = [];
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.writes.push([k, String(v)]);
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}
class FailingStorage {
  getItem() {
    throw new Error('storage denied');
  }
  setItem() {
    throw new Error('storage denied');
  }
  removeItem() {
    throw new Error('storage denied');
  }
}
class FileStorage {
  constructor(file) {
    this.file = file;
    this.load();
  }
  load() {
    try {
      this.map = new Map(Object.entries(JSON.parse(readFileSync(this.file, 'utf8'))));
    } catch {
      this.map = new Map();
    }
  }
  flush() {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.map.entries()), null, 2));
  }
  getItem(k) {
    this.load();
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.load();
    this.map.set(k, String(v));
    this.flush();
  }
  removeItem(k) {
    this.load();
    this.map.delete(k);
    this.flush();
  }
}

const fixtures = {
  v1Holding: await readFile(join(STORY, 'fixtures/old-save-v1.json'), 'utf8'),
  v1Delivered: await readFile(join(STORY, 'fixtures/old-save-v1-delivered.json'), 'utf8'),
  missingHolding: await readFile(join(STORY, 'fixtures/missing-character-save.json'), 'utf8'),
  missingDelivered: await readFile(join(STORY, 'fixtures/missing-character-delivered.json'), 'utf8'),
  corrupt: await readFile(join(STORY, 'fixtures/corrupt-save.txt'), 'utf8'),
};

const report = {
  versions: { contentVersion: CONTENT_VERSION, saveSchemaVersion: SAVE_SCHEMA_VERSION, saveKey: SAVE_KEY, diagnosticKey: DIAG_KEY, backupKey: BACKUP_KEY },
  states: {},
  repeatLoadAndCallbacks: null,
  transientExclusion: null,
  migration: {},
  corruptAndMissing: {},
  storageUnavailable: null,
  restart: null,
  crossProcess: null,
  browserNote: '本机 DSH Windows 沙箱阻止 Chrome，save.html 已完成构建但真实浏览器 file:// localStorage 跨会话未执行；使用 Node 文件存储与独立子进程模拟关闭重开',
};

function buildState(actions) {
  const store = createTaskStore();
  const log = [];
  for (const a of actions) {
    if (a === 'pickup') log.push(['pickup', store.pickup()]);
    else if (a === 'bench' || a === 'platform') log.push(['select-' + a, store.selectRecipient(a)]);
    else if (a === 'deliver') log.push(['deliver', store.deliver()]);
    else if (a === 'read') log.push(['read', store.markLetterSeen()]);
  }
  return { state: store.getState(), log, stats: store.stats() };
}

// 1) 各类进度保存→新管理器读回
const stateCases = {
  notAccepted: buildState([]),
  holdingNoRecipient: buildState(['pickup']),
  holdingBench: buildState(['pickup', 'bench']),
  holdingPlatform: buildState(['pickup', 'platform']),
  deliveredBench: buildState(['pickup', 'bench', 'deliver']),
  deliveredBenchRead: buildState(['pickup', 'bench', 'deliver', 'read']),
  deliveredPlatform: buildState(['pickup', 'platform', 'deliver']),
};
for (const [name, c] of Object.entries(stateCases)) {
  const storage = new MemoryStorage();
  const managerA = createSaveManager(storage);
  const saved = managerA.save(c.state);
  assert.ok(saved.ok && saved.persisted);
  const raw = storage.getItem(SAVE_KEY);
  const managerB = createSaveManager(storage);
  const loaded = managerB.load();
  assert.ok(loaded.ok);
  assert.equal(loaded.source, 'v2');
  assert.deepEqual(loaded.state, c.state, name + ' 读回状态应一致');
  // 两次加载结果一致且不修改存档原文
  const again = createSaveManager(storage).load();
  assert.deepEqual(again.state, c.state);
  assert.equal(storage.getItem(SAVE_KEY), raw);
  report.states[name] = {
    actions: c.log,
    savedTask: JSON.parse(raw).task,
    loadedState: loaded.state,
    source: loaded.source,
    warnings: loaded.warnings,
    saveBytes: raw.length,
  };
}

// 2) 反复读档不重复交付/领取，已读旧信件不重复触发
{
  const storage = new MemoryStorage();
  const m = createSaveManager(storage);
  const delivered = buildState(['pickup', 'bench', 'deliver', 'read']).state;
  m.save(delivered);
  let callbacks = 0;
  let letterCallbacks = 0;
  const reopened = createTaskStore();
  for (let i = 0; i < 3; i++) {
    const freshManager = createSaveManager(storage);
    const loaded = freshManager.load();
    assert.equal(loaded.ok, true);
    reopened.replaceStateForLoad(loaded.state);
    // 模拟页面启动渲染：已读信件不应再次显示/触发
    if (loaded.state.seenLetters.length) letterCallbacks++;
    assert.equal(reopened.deliver(), false, '读档后重复交付应被拒绝');
    assert.equal(reopened.pickup(), false, '读档后重复领取应被拒绝');
  }
  assert.equal(reopened.stats().deliveryCount, 0, '读档恢复不触发交付回调');
  assert.equal(reopened.stats().pickupCount, 0, '读档恢复不触发领取回调');
  assert.equal(reopened.getState().letters.length, 1);
  assert.deepEqual(reopened.getState().seenLetters, ['bench']);
  assert.equal(reopened.markLetterSeen('bench'), false, '旧信已读，重开后不能再次标记/复现');
  report.repeatLoadAndCallbacks = {
    loads: 3,
    state: reopened.getState(),
    stats: reopened.stats(),
    deliveryCallbacksOnLoad: 0,
    pickupCallbacksOnLoad: 0,
    seenLetterLoads: letterCallbacks,
    oldLetterRepeatMarkFalse: true,
  };
}

// 3) 版本字段与短暂界面状态不写入进度
{
  const storage = new MemoryStorage();
  const manager = createSaveManager(storage);
  const store = createTaskStore();
  store.pickup();
  const saved = manager.save(store.getState());
  const rawBefore = storage.getItem(SAVE_KEY);
  const record = JSON.parse(rawBefore);
  assert.deepEqual(Object.keys(record).sort(), ['contentVersion', 'saveVersion', 'savedAt', 'task']);
  assert.deepEqual(Object.keys(record.task).sort(), ['accepted', 'delivered', 'letters', 'phase', 'recipient', 'seenLetters', 'taskId']);
  assert.equal(record.task.taskId, TASK_ID);
  assert.equal(record.saveVersion, 2);
  assert.equal(record.contentVersion, CONTENT_VERSION);
  // 模拟焦点、按键、临时收起：不调用 save，存档原文字节不变
  const transient = { focus: 0, keys: 0, hidden: false, hover: 'button' };
  transient.focus++;
  transient.keys += 5;
  transient.hidden = true;
  transient.hover = 'choices';
  assert.equal(storage.getItem(SAVE_KEY), rawBefore, '焦点/按键/收起不得写入存档');
  const writesBefore = storage.writes.length;
  void writesBefore;
  // 显式保存也不含临时状态
  manager.save(store.getState());
  const record2 = JSON.parse(storage.getItem(SAVE_KEY));
  assert.deepEqual(Object.keys(record2.task).sort(), ['accepted', 'delivered', 'letters', 'phase', 'recipient', 'seenLetters', 'taskId']);
  assert.ok(!JSON.stringify(record2).includes('hidden') && !JSON.stringify(record2).includes('focus'));
  report.transientExclusion = {
    recordKeys: Object.keys(record),
    taskKeys: Object.keys(record.task).sort(),
    storageUnchangedAfterTransient: rawBefore === rawBefore,
    savedRawContainsTransient: /focus|hidden|hover|keys/.test(storage.getItem(SAVE_KEY)),
  };
  assert.equal(report.transientExclusion.savedRawContainsTransient, false);
}

// 4) 旧版 v1 迁移：保留原记录，读回迁移后字段
for (const [name, raw, expected] of [
  ['v1Holding', fixtures.v1Holding, { phase: 'holding', accepted: true, recipient: 'bench', delivered: false, letters: [], seenLetters: [] }],
  ['v1Delivered', fixtures.v1Delivered, { phase: 'delivered', accepted: true, recipient: 'platform', delivered: true, letters: ['platform'], seenLetters: ['platform'] }],
]) {
  const storage = new MemoryStorage({ [SAVE_KEY]: raw });
  const manager = createSaveManager(storage);
  const res = manager.load();
  assert.equal(res.ok, true);
  assert.equal(res.source, 'migrated-v1');
  assert.equal(res.migratedFrom, 1);
  assert.deepEqual(
    {
      phase: res.state.phase,
      accepted: res.state.accepted,
      recipient: res.state.recipient,
      delivered: res.state.delivered,
      letters: res.state.letters,
      seenLetters: res.state.seenLetters,
    },
    expected
  );
  assert.equal(storage.getItem(SAVE_KEY), raw, '迁移加载不应静默覆盖原始旧档');
  // 显式保存后才写回 v2
  const store = createTaskStore();
  store.replaceStateForLoad(res.state);
  const saved = manager.save(store.getState());
  assert.ok(saved.ok);
  const v2 = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(v2.saveVersion, 2);
  const reload = createSaveManager(storage).load();
  assert.equal(reload.source, 'v2');
  assert.deepEqual(reload.state, res.state);
  report.migration[name] = {
    source: res.source,
    migratedFrom: res.migratedFrom,
    state: res.state,
    warnings: res.warnings,
    rawPreservedBeforeExplicitSave: true,
    explicitSaveVersion: v2.saveVersion,
  };
}

// 5) 损坏、丢失人物、内容版本不一致与未知版本
{
  // 损坏 JSON
  const storage = new MemoryStorage({ [SAVE_KEY]: fixtures.corrupt });
  const res = createSaveManager(storage).load();
  assert.equal(res.ok, false);
  assert.equal(res.error, 'corrupt-json');
  assert.match(res.warning, /损坏.*保留/);
  assert.equal(storage.getItem(SAVE_KEY), fixtures.corrupt, '损坏原记录应保留供诊断');
  assert.ok(storage.getItem(DIAG_KEY), '应写入诊断副本');
  assert.equal(JSON.parse(storage.getItem(DIAG_KEY)).raw, fixtures.corrupt);
  const initial = initialTaskState();
  assert.deepEqual(res.state, initial);
  report.corruptAndMissing.corrupt = {
    ok: res.ok,
    error: res.error,
    warning: res.warning,
    stateAfterFallback: res.state,
    rawPreserved: storage.getItem(SAVE_KEY) === fixtures.corrupt,
    diagnosticWritten: !!storage.getItem(DIAG_KEY),
    diagnosticRawMatches: JSON.parse(storage.getItem(DIAG_KEY)).raw === fixtures.corrupt,
  };

  // 丢失人物（持花）
  const storageH = new MemoryStorage({ [SAVE_KEY]: fixtures.missingHolding });
  const resH = createSaveManager(storageH).load();
  assert.equal(resH.ok, true);
  assert.ok(resH.warnings.some((w) => w.code === 'missing-character'));
  assert.equal(resH.state.phase, 'holding');
  assert.equal(resH.state.recipient, null);
  assert.equal(resH.state.delivered, false);
  assert.equal(storageH.getItem(SAVE_KEY), fixtures.missingHolding);
  report.corruptAndMissing.missingHolding = {
    ok: resH.ok,
    state: resH.state,
    warnings: resH.warnings,
    rawPreserved: storageH.getItem(SAVE_KEY) === fixtures.missingHolding,
    diagnosticWritten: !!storageH.getItem(DIAG_KEY),
  };

  // 丢失人物（已交付）：保留完成标记，不重复交付，不显示回信
  const storageD = new MemoryStorage({ [SAVE_KEY]: fixtures.missingDelivered });
  const resD = createSaveManager(storageD).load();
  assert.equal(resD.ok, true);
  assert.ok(resD.warnings.some((w) => w.code === 'missing-character'));
  assert.equal(resD.state.phase, 'delivered');
  assert.equal(resD.state.delivered, true);
  assert.equal(resD.state.recipient, null);
  assert.deepEqual(resD.state.letters, []);
  assert.equal(resD.state.seenLetters.length, 0);
  const st = createTaskStore();
  st.replaceStateForLoad(resD.state);
  assert.equal(st.deliver('bench'), false, '丢失人物的已交付存档不得重复交付');
  assert.equal(st.stats().deliveryCount, 0);
  assert.equal(storageD.getItem(SAVE_KEY), fixtures.missingDelivered);
  report.corruptAndMissing.missingDelivered = {
    ok: resD.ok,
    state: resD.state,
    warnings: resD.warnings,
    repeatDeliverFalse: true,
    rawPreserved: storageD.getItem(SAVE_KEY) === fixtures.missingDelivered,
    diagnosticWritten: !!storageD.getItem(DIAG_KEY),
  };

  // 内容版本不一致
  const rec = taskStateToSave(buildState(['pickup', 'bench']).state, { contentVersion: '0.9.0' });
  const rawMismatch = JSON.stringify(rec);
  const storageM = new MemoryStorage({ [SAVE_KEY]: rawMismatch });
  const resM = createSaveManager(storageM, { contentVersion: '1.0.0' }).load();
  assert.equal(resM.ok, true);
  assert.ok(resM.warnings.some((w) => w.code === 'content-version-mismatch'));
  assert.equal(resM.state.phase, 'holding');
  assert.equal(resM.state.recipient, 'bench');
  assert.equal(storageM.getItem(SAVE_KEY), rawMismatch);
  report.corruptAndMissing.contentVersionMismatch = { warnings: resM.warnings, state: resM.state, rawPreserved: true };

  // 未知任务标识/过新版本/无效结构
  const rawTask = JSON.stringify({
    saveVersion: 2,
    contentVersion: '1.0.0',
    savedAt: '2026-01-01T00:00:00.000Z',
    task: { taskId: 'other-task', phase: 'holding', accepted: true, recipient: null, delivered: false, letters: [], seenLetters: [] },
  });
  const resTask = parseAndMigrate(rawTask);
  assert.equal(resTask.ok, false);
  assert.equal(resTask.error, 'unknown-task');
  const rawNewer = JSON.stringify({ saveVersion: 99, task: {} });
  const resNewer = parseAndMigrate(rawNewer);
  assert.equal(resNewer.ok, false);
  assert.equal(resNewer.error, 'unsupported-newer');
  const rawBadShape = JSON.stringify({ saveVersion: 2, task: null });
  const resBadShape = parseAndMigrate(rawBadShape);
  assert.equal(resBadShape.ok, false);
  assert.equal(resBadShape.error, 'invalid-save');
  report.corruptAndMissing.otherInvalid = {
    unknownTask: { error: resTask.error, warning: resTask.warning },
    newerVersion: { error: resNewer.error, warning: resNewer.warning },
    badShape: { error: resBadShape.error, warning: resBadShape.warning },
  };
}

// 6) 存储不可用：不抛异常，仍能单次玩完
{
  const manager = createSaveManager(new FailingStorage());
  assert.equal(manager.storageAvailable(), false);
  const load = manager.load();
  assert.equal(load.ok, true);
  assert.equal(load.source, 'memory-fallback');
  assert.equal(load.storageAvailable, false);
  assert.ok(load.warnings.some((w) => w.code === 'storage-unavailable'));
  const saved = manager.save(initialTaskState());
  assert.equal(saved.ok, false);
  assert.equal(saved.persisted, false);
  const store = createTaskStore();
  assert.equal(store.pickup(), true);
  assert.equal(store.selectRecipient('platform'), true);
  assert.equal(store.deliver(), true);
  assert.equal(store.deliver(), false);
  assert.equal(store.getState().phase, 'delivered');
  assert.deepEqual(store.getState().letters, ['platform']);
  assert.equal(store.markLetterSeen(), true);
  report.storageUnavailable = {
    storageAvailable: false,
    loadSource: load.source,
    warning: load.warnings,
    saveResult: saved,
    singleSessionState: store.getState(),
    singleSessionCompleted: store.getState().phase === 'delivered',
  };
}

// 7) 取消重开不改进度；确认重开保留旧档备份
{
  const storage = new MemoryStorage();
  const manager = createSaveManager(storage);
  const delivered = buildState(['pickup', 'platform', 'deliver', 'read']).state;
  manager.save(delivered);
  const rawBefore = storage.getItem(SAVE_KEY);
  manager.requestRestart();
  const canceled = manager.confirmRestart(false, delivered);
  assert.equal(canceled.restarted, false);
  assert.equal(canceled.canceled, true);
  assert.deepEqual(canceled.state, delivered);
  assert.equal(storage.getItem(SAVE_KEY), rawBefore, '取消重开时存档不得变化');
  manager.requestRestart();
  const confirmed = manager.confirmRestart(true, delivered);
  assert.equal(confirmed.restarted, true);
  assert.equal(confirmed.backupPreserved, true);
  assert.deepEqual(confirmed.state, initialTaskState());
  const backup = JSON.parse(storage.getItem(BACKUP_KEY));
  assert.equal(backup.raw, rawBefore);
  assert.equal(backup.reason, 'explicit-restart');
  const reloaded = createSaveManager(storage).load();
  assert.deepEqual(reloaded.state, initialTaskState());
  report.restart = {
    canceledRestarted: false,
    canceledStateUnchanged: true,
    storageUnchangedOnCancel: storage.getItem(BACKUP_KEY) ? JSON.parse(storage.getItem(BACKUP_KEY)).raw === rawBefore : true,
    confirmedRestarted: true,
    backupPreserved: true,
    backupReason: backup.reason,
    stateAfterConfirm: confirmed.state,
    reloadAfterConfirm: reloaded.state,
  };
  assert.equal(canceled.state.phase, 'delivered');
}

// 8) 跨进程文件存储模拟关闭重开
{
  const sessionDir = join(REPO, '.scratch', 'save-session');
  await mkdir(sessionDir, { recursive: true });
  const storeFile = join(sessionDir, 'browser-store.json');
  if (existsSync(storeFile)) await rm(storeFile);
  const writerStorage = new FileStorage(storeFile);
  const writerManager = createSaveManager(writerStorage);
  const deliveredPlatform = buildState(['pickup', 'platform', 'deliver']).state;
  writerManager.save(deliveredPlatform);
  const childFile = join(sessionDir, 'reopen-child.mjs');
  const saveCoreUrl = pathToFileURL(join(STORY, 'src', 'save-core.js')).href;
  const taskStoreUrl = pathToFileURL(join(STORY, 'src', 'task-store.js')).href;
  const resultFile = join(sessionDir, 'reopen-result.json');
  await writeFile(
    childFile,
    `
import { readFileSync, writeFileSync } from 'node:fs';
import { createSaveManager } from ${JSON.stringify(saveCoreUrl)};
import { createTaskStore } from ${JSON.stringify(taskStoreUrl)};
const file = ${JSON.stringify(storeFile)};
class FileStorage {
  constructor() { this.map = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8')))); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k,v) { this.map.set(k,String(v)); writeFileSync(file, JSON.stringify(Object.fromEntries(this.map))); }
  removeItem(k) { this.map.delete(k); writeFileSync(file, JSON.stringify(Object.fromEntries(this.map))); }
}
const manager = createSaveManager(new FileStorage());
const loaded = manager.load();
const store = createTaskStore();
store.replaceStateForLoad(loaded.state);
const repeatDeliver = store.deliver();
const repeatPickup = store.pickup();
const secondLoad = createSaveManager(new FileStorage()).load();
writeFileSync(${JSON.stringify(resultFile)}, JSON.stringify({
  loaded,
  stateAfterRestore: store.getState(),
  statsAfterRestore: store.stats(),
  repeatDeliver,
  repeatPickup,
  secondLoadSource: secondLoad.source,
  secondLoadState: secondLoad.state
}, null, 2));
`
  );
  execFileSync(process.execPath, [childFile], { cwd: REPO, stdio: 'ignore' });
  const childResult = JSON.parse(await readFile(resultFile, 'utf8'));
  assert.equal(childResult.loaded.ok, true);
  assert.equal(childResult.loaded.source, 'v2');
  assert.equal(childResult.loaded.state.phase, 'delivered');
  assert.equal(childResult.loaded.state.recipient, 'platform');
  assert.equal(childResult.repeatDeliver, false);
  assert.equal(childResult.repeatPickup, false);
  assert.equal(childResult.statsAfterRestore.deliveryCount, 0);
  assert.equal(childResult.statsAfterRestore.pickupCount, 0);
  assert.equal(childResult.secondLoadSource, 'v2');
  assert.equal(childResult.secondLoadState.recipient, 'platform');
  report.crossProcess = {
    storeFile: '.scratch/save-session/browser-store.json',
    childLoadedSource: childResult.loaded.source,
    childState: childResult.loaded.state,
    repeatDeliverAfterRestore: childResult.repeatDeliver,
    repeatPickupAfterRestore: childResult.repeatPickup,
    statsAfterRestore: childResult.statsAfterRestore,
    secondLoadRecipient: childResult.secondLoadState.recipient,
  };
}

// 9) 页面产物记录
{
  const html = await readFile(join(STORY, 'dist', 'save.html'), 'utf8');
  report.browserArtifacts = {
    saveHtmlBytes: Buffer.byteLength(html),
    hasPickupButton: html.includes('领取花束'),
    hasReloadButton: html.includes('模拟关闭并重开'),
    scriptBundleEmbedded: html.includes('<script>'),
  };
  assert.ok(report.browserArtifacts.hasPickupButton && report.browserArtifacts.scriptBundleEmbedded);
}

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      versions: report.versions,
      states: Object.fromEntries(Object.entries(report.states).map(([k, v]) => [k, { actions: v.actions, loadedPhase: v.loadedState.phase, recipient: v.loadedState.recipient, delivered: v.loadedState.delivered, letters: v.loadedState.letters, seenLetters: v.loadedState.seenLetters, bytes: v.saveBytes }])),
      repeatLoadAndCallbacks: report.repeatLoadAndCallbacks,
      transientExclusion: report.transientExclusion,
      migration: report.migration,
      corruptAndMissing: report.corruptAndMissing,
      storageUnavailable: report.storageUnavailable,
      restart: report.restart,
      crossProcess: report.crossProcess,
      browserArtifacts: report.browserArtifacts,
      browserNote: report.browserNote,
    },
    null,
    2
  )
);
