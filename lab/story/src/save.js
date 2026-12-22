import { createTaskStore, RECIPIENT_NAMES } from './task-store.js';
import {
  createSaveManager,
  initialTaskState,
  taskStateToSave,
  parseAndMigrate,
  SAVE_KEY,
  DIAG_KEY,
  BACKUP_KEY,
  CONTENT_VERSION,
  SAVE_SCHEMA_VERSION,
} from './save-core.js';
import { assets } from './assets.generated.js';

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
let manager = createSaveManager(storage, { contentVersion: assets.contentVersion });
let taskStore = createTaskStore();
const warnings = [];
let lastLetterShown = null;
let transientHidden = false;
let focusCount = 0;
let keyCount = 0;
let restartPending = false;
let ready = false;
let lastLoad = null;
let lastMigrationSource = null;

const stateEl = document.getElementById('state');
const warningEl = document.getElementById('warning');
const letterEl = document.getElementById('letter');
const rawEl = document.getElementById('raw-save');
const confirmRow = document.getElementById('confirm-row');
const transientEl = document.getElementById('transient');

function letterText(recipient) {
  const nodes = assets.storyJson.nodes || [];
  const id = recipient === 'bench' ? 'bench-letter' : 'platform-letter';
  const node = nodes.find((n) => n.id === id);
  if (!node) return '（缺少回信文本）';
  return node.statements.filter((s) => s.kind === 'text').map((s) => s.text).join('\n');
}

function showWarning(list) {
  const msgs = (list || []).map((w) => `[${w.code}] ${w.message}`);
  if (lastMigrationSource) msgs.unshift(`[migrated] 已从 ${lastMigrationSource} 迁移到新版字段（原记录未覆盖）`);
  if (!msgs.length) {
    warningEl.textContent = '';
    warningEl.classList.remove('show');
    return;
  }
  warningEl.textContent = msgs.join('\n');
  warningEl.classList.add('show');
}

function refresh() {
  const s = taskStore.getState();
  const buttonPickup = document.getElementById('pickup');
  const buttonBench = document.getElementById('choose-bench');
  const buttonPlatform = document.getElementById('choose-platform');
  const buttonDeliver = document.getElementById('deliver');
  const buttonRead = document.getElementById('read-letter');
  buttonPickup.disabled = s.phase !== 'not-accepted';
  buttonBench.disabled = s.phase !== 'holding';
  buttonPlatform.disabled = s.phase !== 'holding';
  buttonDeliver.disabled = s.phase !== 'holding' || !s.recipient;
  buttonRead.disabled = s.phase !== 'delivered' || !s.recipient || s.seenLetters.includes(s.recipient);
  if (!s.delivered) {
    letterEl.classList.remove('show');
    letterEl.textContent = '';
  }
  const rawSaved = manager.readKey(SAVE_KEY);
  let fields = '无';
  if (rawSaved) {
    try { fields = JSON.stringify(JSON.parse(rawSaved)?.task ?? null); }
    catch { fields = '存档损坏，保留原文供检查'; }
  }
  const diag = manager.readKey(DIAG_KEY);
  const backup = manager.readKey(BACKUP_KEY);
  rawEl.value = rawSaved || '';
  stateEl.textContent =
    `存档版本: ${SAVE_SCHEMA_VERSION}  内容版本: ${CONTENT_VERSION}  存储可用: ${manager.storageAvailable() ? '是' : '否'}\n` +
    `任务状态（唯一来源）: 阶段=${s.phase}  accepted=${s.accepted}  收花人=${s.recipient ? RECIPIENT_NAMES[s.recipient] + '(' + s.recipient + ')' : '未选'}  delivered=${s.delivered}\n` +
    `回信: ${s.letters.join(',') || '无'}  已读: ${s.seenLetters.join(',') || '无'}  最近显示的回信: ${lastLetterShown || '无'}\n` +
    `领取/交付计数: pickup=${taskStore.stats().pickupCount} delivery=${taskStore.stats().deliveryCount}\n` +
    `读档来源: ${lastLoad?.source || '-'}  警告: ${JSON.stringify(lastLoad?.warnings || [])}\n` +
    `临时状态（不入档）: hidden=${transientHidden} focus=${focusCount} key=${keyCount} 重开确认中=${restartPending}\n` +
    `诊断记录存在: ${diag ? '是' : '否'}  重开前备份存在: ${backup ? '是' : '否'}\n` +
    `已保存任务字段: ${fields}`;
}

function saveNow() {
  const res = manager.save(taskStore.getState());
  refresh();
  return res;
}

function loadFromStorage({ preserveStateOnMemory = false } = {}) {
  manager = createSaveManager(storage, { contentVersion: assets.contentVersion });
  const res = manager.load();
  lastLoad = res;
  lastMigrationSource = res.migratedFrom === 1 ? '旧版 v1' : null;
  warnings.length = 0;
  warnings.push(...(res.warnings || []));
  if (res.source !== 'memory-fallback' || !preserveStateOnMemory) {
    taskStore.replaceStateForLoad(res.state);
  }
  lastLetterShown = null;
  letterEl.classList.remove('show');
  letterEl.textContent = '';
  showWarning(warnings);
  refresh();
  return res;
}

function action(fn) {
  const changed = fn();
  if (changed) {
    // 只在任务状态真正变化时保存稳定字段
    saveNow();
  } else {
    refresh();
  }
  return changed;
}

function pickup() {
  return action(() => taskStore.pickup());
}
function chooseRecipient(id) {
  return action(() => taskStore.selectRecipient(id));
}
function deliver() {
  return action(() => taskStore.deliver());
}
function readLetter() {
  const s = taskStore.getState();
  if (!s.delivered || !s.recipient) return false;
  if (s.seenLetters.includes(s.recipient)) {
    // 重开后旧信不能复现
    lastLetterShown = null;
    refresh();
    return false;
  }
  const changed = taskStore.markLetterSeen(s.recipient);
  if (changed) {
    lastLetterShown = s.recipient;
    letterEl.textContent = letterText(s.recipient);
    letterEl.classList.add('show');
    saveNow();
  }
  return changed;
}
function requestRestart() {
  manager.requestRestart();
  restartPending = true;
  confirmRow.classList.add('show');
  refresh();
  return { pending: true };
}
function confirmRestart(confirmed) {
  if (!restartPending) return { restarted: false, reason: 'no-pending-restart' };
  const res = manager.confirmRestart(confirmed, taskStore.getState());
  restartPending = false;
  confirmRow.classList.remove('show');
  if (!confirmed) {
    refresh();
    return res;
  }
  taskStore.reset(initialTaskState());
  lastLetterShown = null;
  letterEl.classList.remove('show');
  refresh();
  return res;
}
function importRaw(raw, label = '手动导入') {
  try {
    storage.setItem(SAVE_KEY, raw);
  } catch {
    return { ok: false, error: 'storage-unavailable' };
  }
  const res = loadFromStorage();
  lastMigrationSource = res.migratedFrom === 1 ? '旧版 v1' : null;
  showWarning(res.warnings);
  return res;
}
function toggleTransient() {
  transientHidden = !transientHidden;
  transientEl.style.opacity = transientHidden ? '0.4' : '1';
  refresh();
  return transientHidden;
}

document.getElementById('pickup').addEventListener('click', pickup);
document.getElementById('choose-bench').addEventListener('click', () => chooseRecipient('bench'));
document.getElementById('choose-platform').addEventListener('click', () => chooseRecipient('platform'));
document.getElementById('deliver').addEventListener('click', deliver);
document.getElementById('read-letter').addEventListener('click', readLetter);
document.getElementById('save').addEventListener('click', saveNow);
document.getElementById('reload').addEventListener('click', () => loadFromStorage());
document.getElementById('restart').addEventListener('click', requestRestart);
document.getElementById('confirm-yes').addEventListener('click', () => confirmRestart(true));
document.getElementById('confirm-no').addEventListener('click', () => confirmRestart(false));
document.getElementById('import-corrupt').addEventListener('click', () => importRaw(assets.fixtures.corrupt, '损坏样本'));
document.getElementById('import-v1').addEventListener('click', () => importRaw(assets.fixtures.v1, '旧版 v1 样本'));
document.getElementById('import-missing').addEventListener('click', () => importRaw(assets.fixtures.missing, '丢失人物样本'));
document.getElementById('import-raw').addEventListener('click', () => importRaw(rawEl.value, '原始记录'));
document.getElementById('toggle-hide').addEventListener('click', toggleTransient);
document.addEventListener('focusin', () => {
  focusCount++;
  refresh();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') toggleTransient();
  else if (['a', 's', 'd', 'w', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    keyCount++;
    refresh();
  }
});

window.saveApp = {
  ready: false,
  state: () => taskStore.getState(),
  pickup,
  chooseRecipient,
  deliver,
  readLetter,
  saveNow,
  reload: loadFromStorage,
  requestRestart,
  confirmRestart,
  importRaw,
  toggleTransient,
  letterText,
  info: () => ({
    ready,
    contentVersion: assets.contentVersion,
    saveVersion: SAVE_SCHEMA_VERSION,
    storageAvailable: manager.storageAvailable(),
    rawSave: manager.readKey(SAVE_KEY),
    diagnostic: manager.readKey(DIAG_KEY),
    backup: manager.readKey(BACKUP_KEY),
    state: taskStore.getState(),
    taskStats: taskStore.stats(),
    lastLoad,
    lastLetterShown,
    transient: { hidden: transientHidden, focusCount, keyCount, restartPending },
    letterVisible: letterEl.classList.contains('show'),
    warningVisible: warningEl.classList.contains('show'),
  }),
};

loadFromStorage();
ready = true;
window.saveApp.ready = true;
document.body.classList.add('ready');
