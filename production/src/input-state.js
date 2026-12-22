// 输入状态机：键盘、指针/触屏独立追踪，任一来源释放不影响另一来源。
export function createInputState() {
  return {
    keys: {
      forward: false,
      backward: false,
      turnLeft: false,
      turnRight: false,
      lookUp: false,
      lookDown: false,
    },
    movePointers: new Map(), // pointerId -> 'forward' | 'backward'
    lookPointerId: null,
    lookLast: null,
    dragGlobal: null,
  };
}

export function getInputFlags(state) {
  const keys = state.keys;
  const pointerForward = [...state.movePointers.values()].includes('forward');
  const pointerBackward = [...state.movePointers.values()].includes('backward');
  return {
    forward: keys.forward || pointerForward,
    backward: keys.backward || pointerBackward,
    turnLeft: keys.turnLeft,
    turnRight: keys.turnRight,
    lookUp: keys.lookUp,
    lookDown: keys.lookDown,
  };
}

export function pressMovePointer(state, pointerId, direction) {
  state.movePointers.set(pointerId, direction);
}

export function releasePointer(state, pointerId) {
  let changed = false;
  if (state.movePointers.has(pointerId)) {
    state.movePointers.delete(pointerId);
    changed = true;
  }
  if (state.lookPointerId === pointerId) {
    state.lookPointerId = null;
    state.lookLast = null;
    changed = true;
  }
  if (state.dragGlobal && state.dragGlobal.pointerId === pointerId) {
    state.dragGlobal = null;
    changed = true;
  }
  return changed;
}

export function startLookPointer(state, pointerId, x, y) {
  // 已有环视指针时不抢占（多指时第一根环视指保持有效）。
  if (state.lookPointerId !== null && state.lookPointerId !== pointerId) return false;
  state.lookPointerId = pointerId;
  state.lookLast = { x, y };
  return true;
}

export function moveLookPointer(state, pointerId, x, y) {
  if (state.lookPointerId !== pointerId || !state.lookLast) return null;
  const dx = x - state.lookLast.x;
  const dy = y - state.lookLast.y;
  state.lookLast = { x, y };
  return { dx, dy };
}

export function startGlobalDrag(state, pointerId, x, y) {
  state.dragGlobal = { pointerId, lastX: x, lastY: y };
}

export function moveGlobalDrag(state, pointerId, x, y) {
  if (!state.dragGlobal || state.dragGlobal.pointerId !== pointerId) return null;
  const dx = x - state.dragGlobal.lastX;
  const dy = y - state.dragGlobal.lastY;
  state.dragGlobal.lastX = x;
  state.dragGlobal.lastY = y;
  return { dx, dy };
}

export function stopAllInput(state) {
  for (const k of Object.keys(state.keys)) state.keys[k] = false;
  state.movePointers.clear();
  state.lookPointerId = null;
  state.lookLast = null;
  state.dragGlobal = null;
}

export function clearKeys(state) {
  for (const k of Object.keys(state.keys)) state.keys[k] = false;
}

export const KEY_BINDINGS = Object.freeze({
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  turnLeft: ['KeyA', 'ArrowLeft'],
  turnRight: ['KeyD', 'ArrowRight'],
  lookUp: ['KeyQ'],
  lookDown: ['KeyE'],
  recenter: ['KeyR'],
  toggleMode: ['KeyB'],
  help: ['KeyH'],
  sources: ['KeyO'],
  exit: ['Escape'],
});

export const KEYMAP_HELP = Object.freeze([
  { keys: 'W / ↑', action: '沿路线前进' },
  { keys: 'S / ↓', action: '沿路线后退' },
  { keys: 'A / ←', action: '向左转头' },
  { keys: 'D / →', action: '向右转头' },
  { keys: 'Q / E', action: '抬头 / 低头' },
  { keys: 'R', action: '回正（固定朝向约 175°）' },
  { keys: '1 – 5', action: '跳到对应路线视点' },
  { keys: 'B', action: '切换白模 / 夏日' },
  { keys: 'H', action: '打开或关闭操作帮助' },
  { keys: 'O', action: '打开来源与许可说明' },
  { keys: 'Esc', action: '关闭面板；街景中返回地球；飞入中取消' },
  { keys: 'Tab / Enter', action: '移动焦点并激活按钮或地图控件' },
]);
