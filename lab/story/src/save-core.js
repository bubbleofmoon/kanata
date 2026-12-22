/**
 * #58 跨会话存档、旧版迁移、损坏恢复与安全回退核心。
 * 只保存稳定任务字段；焦点、按键、收起/展开等短暂界面状态不进入存档。
 */
import { RECIPIENTS, TASK_ID, STORY_INITIAL_STATE } from './task-store.js';
import { CONTENT_VERSION, SAVE_SCHEMA_VERSION, SAVE_KEY, DIAG_KEY, BACKUP_KEY } from './versions.js';

export { CONTENT_VERSION, SAVE_SCHEMA_VERSION, SAVE_KEY, DIAG_KEY, BACKUP_KEY };

export function cloneTaskState(s = STORY_INITIAL_STATE) {
  return {
    schemaVersion: 1,
    taskId: TASK_ID,
    phase: s.phase || 'not-accepted',
    accepted: !!s.accepted,
    recipient: s.recipient ?? null,
    delivered: !!s.delivered,
    letters: Array.isArray(s.letters) ? [...new Set(s.letters.filter((x) => RECIPIENTS.includes(x)))] : [],
    seenLetters: Array.isArray(s.seenLetters) ? [...new Set(s.seenLetters.filter((x) => RECIPIENTS.includes(x)))] : [],
  };
}

export function initialTaskState() {
  return cloneTaskState(STORY_INITIAL_STATE);
}

/** 只写出稳定字段；不包含 focus/key/hidden/临时选项等界面状态。 */
export function taskStateToSave(taskState, opts = {}) {
  const s = cloneTaskState(taskState);
  return {
    saveVersion: opts.saveVersion ?? SAVE_SCHEMA_VERSION,
    contentVersion: opts.contentVersion ?? CONTENT_VERSION,
    savedAt: opts.savedAt ?? new Date().toISOString(),
    task: {
      taskId: TASK_ID,
      phase: s.phase,
      accepted: s.accepted,
      recipient: s.recipient,
      delivered: s.delivered,
      letters: s.letters,
      seenLetters: s.seenLetters,
    },
  };
}

const warning = (code, message, extra = {}) => ({ code, message, ...extra });

function migrateV1(record, knownRecipients) {
  const warnings = [];
  const accepted = !!record.accepted || record.phase === 'holding' || record.phase === 'delivered';
  let phase = record.delivered ? 'delivered' : accepted || record.holding ? 'holding' : 'not-accepted';
  let rawTarget = record.recipient ?? record.target ?? null;
  let recipient = knownRecipients.includes(rawTarget) ? rawTarget : null;
  let delivered = phase === 'delivered';
  let letters = delivered && recipient ? [recipient] : [];
  let seenLetters = [];
  if (rawTarget && !recipient) {
    warnings.push(
      warning(
        'missing-character',
        delivered
          ? '旧存档中的收花人已不存在，已保留完成标记但无法显示回信；原记录保留供诊断'
          : '旧存档中的收花人已不存在，已保留持花进度并清空收花人'
      )
    );
  }
  const rawSeen = Array.isArray(record.readLetters) ? record.readLetters : Array.isArray(record.seenLetters) ? record.seenLetters : [];
  if (rawSeen.length) {
    seenLetters = rawSeen.filter((x) => x === recipient && knownRecipients.includes(x));
  }
  if (!delivered) {
    letters = [];
    seenLetters = [];
  }
  if (phase === 'not-accepted') {
    recipient = null;
    delivered = false;
    letters = [];
    seenLetters = [];
  }
  return {
    state: cloneTaskState({
      phase,
      accepted: phase !== 'not-accepted',
      recipient,
      delivered,
      letters,
      seenLetters,
    }),
    warnings,
    migratedFrom: 1,
  };
}

function validateV2(record, knownRecipients, currentContentVersion) {
  const warnings = [];
  const task = record.task;
  if (!task || typeof task !== 'object') {
    return { ok: false, error: 'invalid-save', warning: '存档缺少任务字段，已安全回退到新任务起点；原记录保留供诊断' };
  }
  if (task.taskId !== TASK_ID) {
    return { ok: false, error: 'unknown-task', warning: '存档中的任务标识无法识别，已安全回退；原记录保留供诊断' };
  }
  if (!['not-accepted', 'holding', 'delivered'].includes(task.phase)) {
    return { ok: false, error: 'invalid-save', warning: '存档阶段字段无效，已安全回退；原记录保留供诊断' };
  }
  let phase = task.phase;
  let recipient = task.recipient ?? null;
  let delivered = !!task.delivered;
  let accepted = !!task.accepted;
  if (phase === 'not-accepted') {
    if (accepted || delivered || recipient) warnings.push(warning('repaired-state', '未接取存档包含多余进度字段，已规范为未接取'));
    recipient = null;
    delivered = false;
    accepted = false;
  } else if (phase === 'holding') {
    if (!accepted) {
      accepted = true;
      warnings.push(warning('repaired-state', '持花存档缺少 accepted 标记，已补全'));
    }
    if (delivered) {
      delivered = false;
      warnings.push(warning('repaired-state', '持花存档带有已交付标记，已按持花处理'));
    }
  } else {
    accepted = true;
    if (!delivered) {
      delivered = true;
      warnings.push(warning('repaired-state', '已交付存档缺少 delivered 标记，已补全'));
    }
  }
  let originalRecipient = recipient;
  if (recipient !== null && !knownRecipients.includes(recipient)) {
    warnings.push(
      warning(
        'missing-character',
        phase === 'delivered'
          ? '存档中的收花人（' + recipient + '）已不存在，已保留完成标记，无法显示回信；原记录保留供诊断'
          : '存档中的收花人（' + recipient + '）已不存在，已回到持花未选状态；原记录保留供诊断'
      )
    );
    recipient = null;
  }
  let letters = Array.isArray(task.letters)
    ? task.letters.filter((x) => knownRecipients.includes(x))
    : [];
  letters = [...new Set(letters)];
  let seenLetters = Array.isArray(task.seenLetters)
    ? task.seenLetters.filter((x) => knownRecipients.includes(x))
    : [];
  seenLetters = [...new Set(seenLetters)];
  if (phase === 'not-accepted') {
    letters = [];
    seenLetters = [];
  }
  if (phase === 'holding') {
    letters = [];
    seenLetters = [];
  }
  if (phase === 'delivered') {
    if (recipient && !letters.includes(recipient)) {
      letters.push(recipient);
      warnings.push(warning('repaired-state', '已交付存档缺少回信记录，已按收花人补全'));
    }
    seenLetters = seenLetters.filter((x) => x === recipient || letters.includes(x));
  }
  if (record.contentVersion && record.contentVersion !== currentContentVersion) {
    warnings.push(
      warning(
        'content-version-mismatch',
        `内容版本不同（存档 ${record.contentVersion}，当前 ${currentContentVersion}），已按兼容字段读取，原记录保留`
      )
    );
  }
  return {
    ok: true,
    state: cloneTaskState({ phase, accepted, recipient, delivered, letters, seenLetters }),
    warnings,
    migratedFrom: null,
    originalRecipient: originalRecipient !== recipient ? originalRecipient : undefined,
    contentVersion: record.contentVersion || null,
  };
}

/**
 * 解析并校验/迁移 JSON 字符串。失败时返回初始状态且保留 raw 供诊断，不覆盖调用方存储。
 */
export function parseAndMigrate(raw, opts = {}) {
  const contentVersion = opts.contentVersion ?? CONTENT_VERSION;
  const knownRecipients = opts.knownRecipients ?? RECIPIENTS;
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, source: 'none', state: initialTaskState(), save: null, warnings: [], raw: raw ?? null };
  }
  let record;
  try {
    record = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: 'corrupt-json',
      warning: '存档格式损坏（JSON 无法解析），已安全回退到新任务起点；原记录保留供诊断',
      state: initialTaskState(),
      warnings: [warning('corrupt-json', '存档损坏，无法读取 JSON。已回到新任务起点，原记录保留。')],
      raw,
    };
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return {
      ok: false,
      error: 'invalid-save',
      warning: '存档结构无效，已安全回退到新任务起点；原记录保留供诊断',
      state: initialTaskState(),
      warnings: [warning('invalid-save', '存档根节点不是对象')],
      raw,
    };
  }
  const version = record.saveVersion ?? record.version;
  if (version === 1) {
    const migrated = migrateV1(record, knownRecipients);
    return {
      ok: true,
      source: 'migrated-v1',
      state: migrated.state,
      save: record,
      warnings: migrated.warnings,
      migratedFrom: 1,
      raw,
    };
  }
  if (version === SAVE_SCHEMA_VERSION) {
    const validated = validateV2(record, knownRecipients, contentVersion);
    if (!validated.ok) {
      return {
        ok: false,
        error: validated.error,
        warning: validated.warning,
        state: initialTaskState(),
        warnings: [warning(validated.error, validated.warning)],
        raw,
      };
    }
    return {
      ok: true,
      source: 'v2',
      state: validated.state,
      save: record,
      warnings: validated.warnings,
      migratedFrom: validated.migratedFrom,
      originalRecipient: validated.originalRecipient,
      raw,
    };
  }
  if (typeof version === 'number' && version > SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: 'unsupported-newer',
      warning: `存档版本 ${version} 高于当前程序支持的版本 ${SAVE_SCHEMA_VERSION}，已保留原记录并安全回退`,
      state: initialTaskState(),
      warnings: [warning('unsupported-newer', '存档版本过新: ' + version)],
      raw,
    };
  }
  return {
    ok: false,
    error: 'unsupported-version',
    warning: '存档版本缺失或不受支持，已安全回退；原记录保留供诊断',
    state: initialTaskState(),
    warnings: [warning('unsupported-version', '未识别的存档版本: ' + version)],
    raw,
  };
}

function safeGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch (err) {
    return { __error: err };
  }
}

export function checkStorageAvailable(storage) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') return false;
  try {
    const probe = '__kanata_storage_probe__';
    storage.setItem(probe, '1');
    const ok = storage.getItem(probe) === '1';
    storage.removeItem(probe);
    return ok;
  } catch {
    return false;
  }
}

export function createSaveManager(storage, opts = {}) {
  const saveKey = opts.saveKey ?? SAVE_KEY;
  const diagKey = opts.diagKey ?? DIAG_KEY;
  const backupKey = opts.backupKey ?? BACKUP_KEY;
  const contentVersion = opts.contentVersion ?? CONTENT_VERSION;
  let available = checkStorageAvailable(storage);
  let pendingRestart = null;
  let lastLoad = null;

  function writeDiagnostic(entry) {
    if (!available) return false;
    try {
      storage.setItem(diagKey, JSON.stringify(entry));
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    if (!available) {
      const res = {
        ok: true,
        source: 'memory-fallback',
        state: initialTaskState(),
        warnings: [warning('storage-unavailable', '本地存储不可用，本次会话仍可单次完成；进度不会跨会话保存')],
        storageAvailable: false,
      };
      lastLoad = res;
      return res;
    }
    const raw = safeGet(storage, saveKey);
    if (raw && raw.__error) {
      available = false;
      const res = {
        ok: true,
        source: 'memory-fallback',
        state: initialTaskState(),
        warnings: [warning('storage-unavailable', '读取本地存储失败，已回退为单次会话')],
        storageAvailable: false,
      };
      lastLoad = res;
      return res;
    }
    const res = parseAndMigrate(raw, { contentVersion, knownRecipients: opts.knownRecipients });
    const entry = { ...res, storageAvailable: available };
    if (!res.ok || res.warnings?.length) {
      const diag = writeDiagnostic({
        at: new Date().toISOString(),
        saveKey,
        raw,
        ok: res.ok,
        error: res.error || null,
        warnings: res.warnings || [],
        originalRecipient: res.originalRecipient,
      });
      entry.diagnosticWritten = diag;
      entry.rawPreserved = available && safeGet(storage, saveKey) === raw;
    } else {
      entry.rawPreserved = true;
    }
    lastLoad = entry;
    return entry;
  }

  function save(taskState) {
    if (!available) return { ok: false, error: 'storage-unavailable', persisted: false };
    const record = taskStateToSave(taskState, { contentVersion });
    try {
      storage.setItem(saveKey, JSON.stringify(record));
      return { ok: true, persisted: true, record };
    } catch (err) {
      available = false;
      return { ok: false, error: 'storage-unavailable', persisted: false, message: err.message };
    }
  }

  function requestRestart() {
    pendingRestart = { pending: true, requiresConfirm: true };
    return { ...pendingRestart };
  }

  function confirmRestart(confirmed, currentState) {
    if (!pendingRestart) return { restarted: false, reason: 'no-pending-restart', state: cloneTaskState(currentState) };
    if (!confirmed) {
      pendingRestart = null;
      return {
        restarted: false,
        canceled: true,
        state: cloneTaskState(currentState),
        storageUnchanged: true,
      };
    }
    pendingRestart = null;
    const oldRaw = available ? safeGet(storage, saveKey) : null;
    if (available && typeof oldRaw === 'string' && oldRaw.length) {
      try {
        storage.setItem(
          backupKey,
          JSON.stringify({ at: new Date().toISOString(), reason: 'explicit-restart', raw: oldRaw })
        );
      } catch {}
    }
    const fresh = initialTaskState();
    const saved = save(fresh);
    return { restarted: true, state: fresh, backupPreserved: !!oldRaw, saveResult: saved };
  }

  return {
    storageAvailable() {
      if (available) available = checkStorageAvailable(storage);
      return available;
    },
    load,
    save,
    requestRestart,
    confirmRestart,
    readKey(key) {
      if (!available) return null;
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    lastLoad() {
      return lastLoad;
    },
    parseAndMigrate,
  };
}
