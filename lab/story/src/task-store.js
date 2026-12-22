/**
 * 送花任务唯一权威状态来源（#57 / #58）。
 * 剧情运行时只能读取 getState() 并通过 applyIntent 请求变更；不得另存一套任务进度。
 */
export const RECIPIENTS = ['bench', 'platform'];
export const RECIPIENT_NAMES = {
  bench: '站前长椅乘客',
  platform: '站台候车人',
};
export const TASK_ID = 'flower-order-1';
export const STORY_INITIAL_STATE = Object.freeze({
  schemaVersion: 1,
  taskId: TASK_ID,
  phase: 'not-accepted',
  accepted: false,
  recipient: null,
  delivered: false,
  letters: [],
  seenLetters: [],
});

function cloneState(s) {
  return {
    schemaVersion: s.schemaVersion,
    taskId: s.taskId,
    phase: s.phase,
    accepted: s.accepted,
    recipient: s.recipient,
    delivered: s.delivered,
    letters: [...s.letters],
    seenLetters: [...s.seenLetters],
  };
}

export function createTaskStore(initial = null) {
  let state = cloneState(initial || STORY_INITIAL_STATE);
  const listeners = new Set();
  const history = [];
  let deliveryCount = 0;
  let pickupCount = 0;

  function emit(reason, changed) {
    for (const fn of listeners) fn(cloneState(state), { reason, changed });
  }

  function setState(next, reason, changed) {
    state = cloneState(next);
    if (changed) history.push({ reason, at: Date.now(), state: cloneState(state) });
    emit(reason, changed);
    return changed;
  }

  const store = {
    getState() {
      return cloneState(state);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    history() {
      return history.map((h) => ({ ...h, state: cloneState(h.state) }));
    },
    stats() {
      return { pickupCount, deliveryCount, state: cloneState(state) };
    },
    pickup() {
      if (state.phase !== 'not-accepted') return false;
      pickupCount++;
      state = { ...state, phase: 'holding', accepted: true, recipient: null, delivered: false };
      emit('pickup', true);
      history.push({ reason: 'pickup', at: Date.now(), state: cloneState(state) });
      return true;
    },
    selectRecipient(recipient) {
      if (state.phase !== 'holding') return false;
      if (!RECIPIENTS.includes(recipient)) return false;
      if (state.recipient === recipient) return false;
      state = { ...state, recipient };
      emit('select-recipient', true);
      history.push({ reason: 'select-recipient', at: Date.now(), state: cloneState(state) });
      return true;
    },
    deliver(recipient = null) {
      if (state.phase !== 'holding' || state.delivered) return false;
      const target = recipient ?? state.recipient;
      if (!RECIPIENTS.includes(target)) return false;
      // 先固定收花人，再一次性交付；之后任何重复调用都返回 false
      state = {
        ...state,
        recipient: target,
        phase: 'delivered',
        delivered: true,
        letters: state.letters.includes(target) ? state.letters : [...state.letters, target],
      };
      deliveryCount++;
      emit('deliver', true);
      history.push({ reason: 'deliver', at: Date.now(), state: cloneState(state) });
      return true;
    },
    markLetterSeen(recipient = state.recipient) {
      if (!state.delivered || !RECIPIENTS.includes(recipient)) return false;
      if (recipient !== state.recipient) return false;
      if (state.seenLetters.includes(recipient)) return false;
      state = { ...state, seenLetters: [...state.seenLetters, recipient] };
      emit('letter-seen', true);
      history.push({ reason: 'letter-seen', at: Date.now(), state: cloneState(state) });
      return true;
    },
    applyIntent(intent) {
      if (!intent || typeof intent !== 'object') return false;
      if (intent.type === 'pickup') return store.pickup();
      if (intent.type === 'deliver') return store.deliver(intent.recipient);
      if (intent.type === 'select') return store.selectRecipient(intent.recipient);
      if (intent.type === 'letter-seen') return store.markLetterSeen(intent.recipient);
      return false;
    },
    reset(next = null) {
      const nextState = next ? cloneState(next) : cloneState(STORY_INITIAL_STATE);
      state = nextState;
      emit('reset', true);
      history.push({ reason: 'reset', at: Date.now(), state: cloneState(state) });
      return store;
    },
    replaceStateForLoad(next) {
      // 读档恢复不触发交付/领取回调，也不增加 pickup/delivery 计数
      state = cloneState(next);
      emit('load', false);
      return cloneState(state);
    },
  };
  return store;
}
