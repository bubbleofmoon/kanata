import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import * as T from 'three';
import { road, move, foot } from '../src/world.js';
import { street } from '../src/street.js';
import { buildStation } from '../src/station.js';
import { neighbors } from '../src/neighbors.js';
import { grow } from '../src/garden.js';
import { shopping } from '../src/shops.js';
import { town, utilities } from '../src/town.js';
import { railway } from '../src/rail.js';
import { buildTrain } from '../src/train.js';
import {
  FLOWER_TARGETS,
  FLOWER_RECIPIENTS,
  flowerZoneAt,
  createFlowerModel,
  createFlowerQuest,
} from '../src/flower.js';
import { timetable, cycle } from '../src/train.js';
import { frame, duration } from '../src/tour.js';
import {
  FLOWER_START,
  STREET_TO_COUNTER,
  COUNTER_TO_BENCH,
  COUNTER_TO_PLATFORM,
  BENCH_TO_PLATFORM,
  PLATFORM_TO_BENCH,
} from './flower-routes.mjs';

const results = { checks: [], errors: [], network: [] };
const pass = (name, detail) => {
  results.checks.push({ name, ok: true, detail });
  console.log('PASS', name, detail === undefined ? '' : JSON.stringify(detail));
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 1. 时间线与导览几何
let moving = 0,
  open = 0,
  across = 0;
for (let j = 0; j < cycle * 100; j++) {
  const t = j / 100;
  const { x, barrier, door, speed } = timetable(t);
  if (speed > 0) moving++;
  if (door > 0) {
    open++;
    assert.ok(Math.abs(speed) < 0.0001);
    assert.ok(Math.abs(x + 35.5) < 0.0001);
  }
  if (x < 3.43 && x + 29.6 > -3.43) {
    across++;
    assert.ok(Math.abs(barrier - 1) < 0.0001);
  }
}
assert.ok(open > 700 && moving > 2600 && across > 400);
pass('train-cycle', { moving, open, across });

// 2. 从真实场景生成碰撞块，核对路径点、交互区与边界。
const euler = new T.Euler();
class MockPainter {
  constructor() {
    this.blocks = [];
    this.frame = new T.Matrix4();
    this.art = { draw: () => [0, 0, 1, 1] };
    this.wiggle = 0;
    this.zone = 'world';
  }
  at(x, y, z, yaw, fn, rx = 0, rz = 0) {
    const prev = this.frame;
    this.frame = new T.Matrix4().makeRotationFromEuler(euler.set(rx, yaw, rz, 'YXZ'));
    this.frame.setPosition(x, y, z).premultiply(prev);
    fn(this);
    this.frame = prev;
  }
  point(x, y, z) {
    return new T.Vector3(x, y, z).applyMatrix4(this.frame);
  }
  block(x, z, w, d) {
    const v = this.point(x, 0, z);
    const a = this.frame.elements;
    this.blocks.push({ x: v.x, z: v.z, w: w * 0.5, d: d * 0.5, c: a[0], s: a[8] });
  }
  circle(x, z, r) {
    const v = this.point(x, 0, z);
    this.blocks.push({ x: v.x, z: v.z, r });
  }
  flush() {}
}
const raw = new MockPainter();
const b = new Proxy(raw, {
  get(target, prop) {
    if (prop in target) return Reflect.get(target, prop);
    return () => {};
  },
});
const scene = { add() {} };
road(b);
street(b);
buildStation(b);
neighbors(b);
grow(b);
shopping(b, scene);
town(b);
utilities(b);
railway(b, scene);
buildTrain(b, scene);
assert.equal(b.blocks.length, 106);
const blocks = b.blocks;
function overlaps(x, z, r = 0.236) {
  return blocks.filter((o) => {
    const sx = x - o.x,
      sz = z - o.z;
    if (o.r) return Math.hypot(sx, sz) < o.r + r;
    const u = Math.abs(sx * o.c - sz * o.s),
      v = Math.abs(sx * o.s + sz * o.c);
    return Math.hypot(Math.max(0, u - o.w), Math.max(0, v - o.d)) < r;
  });
}
for (const [name, x, z] of [
  ['view0', FLOWER_START[0], FLOWER_START[1]],
  ['counter', FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z],
  ['bench', FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z],
  ['platform', FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z],
]) {
  assert.deepEqual(overlaps(x, z), [], name + ' obstructed');
}
for (let j = 0; j < duration * 60; j++) {
  const f = frame(j / 60);
  assert.deepEqual(overlaps(f.x, f.z), [], 'tour obstruction ' + (j / 60).toFixed(2));
}
pass('blocks-and-tour', { blocks: blocks.length, tourFrames: Math.round(duration * 60) });

const routes = {
  STREET_TO_COUNTER,
  COUNTER_TO_BENCH,
  COUNTER_TO_PLATFORM,
  BENCH_TO_PLATFORM,
  PLATFORM_TO_BENCH,
};
for (const [name, points] of Object.entries(routes)) {
  const pos = { x: points[0][0], z: points[0][1] };
  for (const [i, [x, z]] of points.slice(1).entries()) {
    move(pos, x - pos.x, z - pos.z, blocks);
    const err = Math.hypot(pos.x - x, pos.z - z);
    assert.ok(err < 0.04, name + ' waypoint ' + (i + 1) + ' off by ' + err.toFixed(3));
    assert.deepEqual(overlaps(pos.x, pos.z), [], name + ' overlaps at ' + (i + 1));
  }
  const zone = flowerZoneAt(pos.x, pos.z, foot(pos.x, pos.z) + 1.58);
  if (name === 'STREET_TO_COUNTER') assert.equal(zone, 'counter');
  if (name === 'COUNTER_TO_BENCH' || name === 'PLATFORM_TO_BENCH')
    assert.equal(zone, 'bench');
  if (name === 'COUNTER_TO_PLATFORM' || name === 'BENCH_TO_PLATFORM')
    assert.equal(zone, 'platform');
}
for (const [name, x, z] of [
  ['window-outside', 4.4, 25.8],
  ['flower-stand', 4.9, 25.8],
  ['behind-bench', -15.74, 19.45],
  ['platform-other-sitter', -17.732, 4.7],
  ['platform-edge', -11.36, 2.2],
]) {
  assert.equal(flowerZoneAt(x, z, foot(x, z) + 1.58), null, name);
}
assert.equal(flowerZoneAt(6.68, 25.8, foot(6.68, 25.8) + 1.9), null, 'height check');
pass('routes-and-zones', Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, v.length])));

// 3. 纯进度模型：只持一束、目标唯一、只交付一次。
const model = createFlowerModel();
assert.equal(model.snapshot().bouquets, 0);
assert.equal(model.deliver('bench'), false);
assert.equal(model.choose('bench'), false);
assert.equal(model.pickup(), true);
assert.equal(model.pickup(), false);
assert.equal(model.choose('bench'), true);
assert.equal(model.choose('platform'), false);
assert.equal(model.deliver('platform'), false);
assert.equal(model.deliver('bench'), true);
assert.equal(model.deliver('bench'), false);
assert.equal(model.snapshot().bouquets, 0);
assert.equal(model.snapshot().letter, 'bench');
assert.notEqual(FLOWER_RECIPIENTS.bench.letter, FLOWER_RECIPIENTS.platform.letter);
model.reset();
assert.deepEqual(model.snapshot(), { stage: 'idle', recipient: null, bouquets: 0, letter: null });
pass('flower-model', 'single bouquet, locked recipient, single delivery, distinct letters');

// 4. 轻量 DOM 模拟，执行界面状态机与双击/重玩/焦点分支。
class FakeEl {
  constructor(id) {
    this.id = id;
    this.tag = 'button';
    this.hidden = false;
    this.textContent = '';
    this.innerHTML = '';
    this.className = '';
    this.style = {};
    this.onclick = null;
    this.children = [];
    this.parent = null;
    this.focused = 0;
  }
  add(child) {
    child.parent = this;
    this.children.push(child);
  }
  focus() {
    document.activeElement = this;
    this.focused++;
  }
  blur() {
    if (document.activeElement === this) document.activeElement = null;
  }
  closest(selector) {
    let node = this;
    while (node) {
      if (selector === '[hidden]' && node.hidden) return node;
      node = node.parent;
    }
    return null;
  }
  querySelectorAll(selector) {
    return selector === 'button' ? this.children.filter((c) => c.tag === 'button') : [];
  }
  clickEvent(detail = 0) {
    this.onclick?.({ target: this, detail });
  }
}
const dom = new Map();
function makeEl(id, parent, tag = 'button', hidden = false) {
  const node = new FakeEl(id);
  node.tag = tag;
  node.hidden = hidden;
  if (parent) {
    parent.add(node);
  }
  dom.set(id, node);
  return node;
}
const make = (id, hidden = false) => makeEl(id, null, 'div', hidden);
const pickPanel = make('pickPanel', true);
const chooseBench = makeEl('choose-bench', pickPanel);
const choosePlatform = makeEl('choose-platform', pickPanel);
const pickClose = makeEl('pick-close', pickPanel);
const letterPanel = make('letterPanel', true);
const letterTitle = makeEl('letterTitle', letterPanel, 'h2');
const letterTo = makeEl('letterTo', letterPanel, 'p');
const letterBody = makeEl('letterBody', letterPanel, 'div');
const letterClose = makeEl('letter-close', letterPanel);
const letterReplay = makeEl('letter-replay', letterPanel);
const confirmPanel = make('confirmPanel', true);
const confirmCancel = makeEl('confirm-cancel', confirmPanel);
const confirmOk = makeEl('confirm-ok', confirmPanel);
for (const [id, tag] of [
  ['q-bag', 'span'],
  ['q-title', 'b'],
  ['q-next', 'p'],
  ['q-warn', 'p'],
  ['q-choose', 'button'],
  ['q-read', 'button'],
  ['q-replay', 'button'],
  ['act', 'button'],
  ['act-label', 'span'],
  ['toast', 'div'],
]) {
  makeEl(id, null, tag, false);
}
const fakeCanvas = new FakeEl('view');
globalThis.document = {
  activeElement: null,
  getElementById: (id) => {
    const node = dom.get(id);
    if (!node) throw new Error('Missing element #' + id);
    return node;
  },
};
let pos = { x: FLOWER_START[0], y: foot(FLOWER_START[0], FLOWER_START[1]) + 1.58, z: FLOWER_START[1] };
const flags = { tour: false, hidden: false, output: false };
let jumps = 0,
  clears = 0,
  toasts = [],
  clearedToasts = 0;
const quest = createFlowerQuest({
  canvas: fakeCanvas,
  getPos: () => pos,
  getFlags: () => flags,
  jump: (i) => {
    jumps++;
    assert.equal(i, 0);
    pos = { x: FLOWER_START[0], y: foot(FLOWER_START[0], FLOWER_START[1]) + 1.58, z: FLOWER_START[1] };
  },
  clearInput: () => clears++,
  toast: (txt) => toasts.push(txt),
  clearToast: () => {
    clearedToasts++;
    toasts = [];
  },
});
const at = (x, z, dy = 0) => {
  pos = { x, y: foot(x, z) + 1.58 + dy, z };
  quest.update();
};
const info = () => quest.status();
const key = (code, extra = {}) => {
  let prevented = false;
  const handled = quest.handleModalKey({
    code,
    shiftKey: false,
    preventDefault: () => (prevented = true),
    ...extra,
  });
  return { handled, prevented };
};

quest.update();
assert.equal(document.getElementById('q-bag').innerHTML.includes('未持花'), true);
assert.equal(document.getElementById('q-title').textContent, '去原田花店取花');
assert.equal(document.getElementById('act').hidden, true);
assert.equal(document.getElementById('q-choose').hidden, true);
assert.equal(document.getElementById('q-read').hidden, true);
assert.equal(quest.interact(), false);
at(4.4, 25.8);
assert.equal(info().zone, null);
assert.equal(document.getElementById('act').hidden, true);
assert.equal(quest.interact(), false);
at(FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z);
assert.equal(info().zone, 'counter');
assert.equal(document.getElementById('act').hidden, false);
assert.equal(document.getElementById('act-label').textContent, '取花');
assert.equal(quest.interact(), true);
assert.equal(info().stage, 'held');
assert.equal(info().bouquets, 1);
assert.equal(info().dialog, 'pick');
assert.equal(pickPanel.hidden, false);
assert.equal(document.activeElement, chooseBench);
assert.equal(document.getElementById('q-choose').hidden, false);
assert.equal(document.getElementById('act').hidden, true);
assert.equal(quest.interact(), false);
// 双击第二下不能穿透选择。
chooseBench.clickEvent(2);
assert.equal(info().recipient, null);
assert.equal(info().dialog, 'pick');
// Esc 收起选择，保留花束和续选入口。
assert.equal(key('Escape').handled, true);
assert.equal(pickPanel.hidden, true);
assert.equal(info().dialog, null);
assert.equal(info().stage, 'held');
assert.equal(document.activeElement, fakeCanvas);
assert.equal(document.getElementById('q-choose').hidden, false);
// 从任务栏续选，Tab 焦点循环。
document.getElementById('q-choose').clickEvent();
assert.equal(info().dialog, 'pick');
assert.equal(document.activeElement, chooseBench);
key('Tab');
assert.equal(document.activeElement, choosePlatform);
key('Tab', { shiftKey: true });
assert.equal(document.activeElement, chooseBench);
// 选择站台并锁定。
choosePlatform.clickEvent();
assert.equal(info().recipient, 'platform');
assert.equal(info().dialog, null);
assert.equal(document.getElementById('q-choose').hidden, true);
assert.ok(toasts.some((t) => t.includes('站台的旅人')));
chooseBench.clickEvent();
assert.equal(info().recipient, 'platform');
// 走错人：保留花束，提示正确方向，按钮不出现，旧按钮不能隔空生效。
at(FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z);
assert.equal(info().zone, 'bench');
assert.equal(document.getElementById('q-warn').hidden, false);
assert.ok(document.getElementById('q-warn').textContent.includes('站台'));
assert.equal(document.getElementById('act').hidden, true);
assert.equal(quest.interact(), false);
assert.equal(info().stage, 'held');
document.getElementById('act').clickEvent();
assert.equal(info().stage, 'held');
assert.ok(toasts.some((t) => t.includes('走错了')));
at(0, 25.8);
assert.equal(document.getElementById('q-warn').hidden, true);
// 到正确目标，交付一次，确认键不会同时关信，双击不会关信。
at(FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z);
assert.equal(document.getElementById('act').hidden, false);
assert.equal(document.getElementById('act-label').textContent, '把花交给站台的旅人');
assert.equal(quest.interact(), true);
assert.equal(info().stage, 'delivered');
assert.equal(info().recipient, 'platform');
assert.equal(info().bouquets, 0);
assert.equal(info().letter, 'platform');
assert.equal(info().dialog, 'letter');
assert.equal(letterPanel.hidden, false);
assert.equal(letterTitle.textContent, FLOWER_RECIPIENTS.platform.letterTitle);
assert.equal(letterBody.textContent, FLOWER_RECIPIENTS.platform.letter);
assert.equal(document.getElementById('q-read').hidden, false);
assert.equal(document.getElementById('act').hidden, true);
assert.equal(document.activeElement, letterClose);
assert.equal(key('KeyE').handled, true);
assert.equal(info().dialog, 'letter');
letterPanel.clickEvent(2);
assert.equal(info().dialog, 'letter');
await sleep(360);
letterPanel.clickEvent(2);
assert.equal(info().dialog, null);
assert.equal(info().stage, 'delivered');
assert.equal(document.activeElement, fakeCanvas);
// 重读同一封回信。
document.getElementById('q-read').clickEvent();
assert.equal(info().dialog, 'letter');
assert.equal(letterBody.textContent, FLOWER_RECIPIENTS.platform.letter);
// 信末重玩：取消回到原信，确认清空并回街口。
letterReplay.clickEvent();
assert.equal(info().dialog, 'confirm');
assert.equal(letterPanel.hidden, false);
confirmCancel.clickEvent();
assert.equal(info().dialog, 'letter');
assert.equal(letterPanel.hidden, false);
assert.equal(info().stage, 'delivered');
assert.equal(info().recipient, 'platform');
letterReplay.clickEvent();
assert.equal(info().dialog, 'confirm');
const clearsBefore = clears;
confirmOk.clickEvent();
assert.equal(info().stage, 'idle');
assert.equal(info().recipient, null);
assert.equal(info().letter, null);
assert.equal(info().dialog, null);
assert.equal(letterPanel.hidden, true);
assert.equal(pickPanel.hidden, true);
assert.equal(confirmPanel.hidden, true);
assert.equal(jumps, 1);
assert.ok(clears > clearsBefore);
assert.ok(clearedToasts >= 1);
assert.equal(document.getElementById('q-read').hidden, true);
assert.equal(document.getElementById('q-choose').hidden, true);
assert.ok(document.getElementById('q-title').textContent.includes('原田花店'));
assert.equal(pos.x, FLOWER_START[0]);
assert.equal(pos.z, FLOWER_START[1]);
// 导览、隐藏界面、出片模式与未接取状态都禁用交互。
at(FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z);
for (const f of ['tour', 'hidden', 'output']) {
  flags[f] = true;
  quest.update();
  assert.equal(document.getElementById('act').hidden, true, f);
  assert.equal(quest.interact(), false, f);
  assert.equal(info().stage, 'idle', f);
  flags[f] = false;
  quest.update();
}
// 交付后的双击与旧按钮不会产生第二封信。
at(FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z);
assert.equal(quest.interact(), true);
chooseBench.clickEvent();
assert.equal(info().recipient, 'bench');
at(FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z);
assert.equal(quest.interact(), true);
assert.equal(info().stage, 'delivered');
assert.equal(info().recipient, 'bench');
assert.equal(letterTitle.textContent, FLOWER_RECIPIENTS.bench.letterTitle);
document.getElementById('act').clickEvent();
assert.equal(info().dialog, 'letter');
assert.equal(document.getElementById('letterBody').textContent, FLOWER_RECIPIENTS.bench.letter);
pass('flower-ui-state-machine', {
  toasts: toasts.length,
  clears,
  panels: ['pick', 'letter', 'confirm'],
});

// 5. 构建产物与源码接线核对。
const html = await readFile(new URL('../dist/Sakurazawa.html', import.meta.url), 'utf8');
assert.ok(html.length > 500000);
assert.ok(html.includes('Required Notice: KANATA'));
assert.ok(html.includes('Three.js'));
assert.ok(html.includes('今天最后一束花'));
assert.ok(html.includes('我总在这张长椅上等妹妹放学'));
assert.ok(html.includes('明天就要在新城开始第一份工作'));
assert.ok(!/<script[^>]+src=/i.test(html), 'external script');
assert.ok(!/<link[^>]+stylesheet/i.test(html), 'external stylesheet');
const mainSrc = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const flowerSrc = await readFile(new URL('../src/flower.js', import.meta.url), 'utf8');
const ids = new Set();
for (const src of [mainSrc, flowerSrc]) {
  for (const m of src.matchAll(/\bel\('([^']+)'\)/g)) ids.add(m[1]);
}
assert.ok(ids.size > 10);
for (const id of ids) {
  assert.ok(html.includes('id="' + id + '"'), 'missing #' + id);
}
for (const needle of [
  'createFlowerQuest',
  'flower.interact()',
  'flower.handleModalKey(e)',
  'flower: flower.status()',
  'flower.update()',
]) {
  assert.ok(mainSrc.includes(needle), 'main wiring ' + needle);
}
pass('artifact-and-wiring', { htmlBytes: Buffer.byteLength(html), ids: ids.size });

results.ok = true;
results.browser = 'not run in Node check';
await mkdir('test-results', { recursive: true });
await writeFile('test-results/flower-check.json', JSON.stringify(results, null, 2));
console.log('flower-check OK');
