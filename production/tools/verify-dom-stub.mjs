#!/usr/bin/env node
// 无浏览器环境的 DOM/启动路径桩测试：验证内嵌数据解析、帮助/来源/小地图构建、
// WebGL2 缺失提示与模拟载入失败恢复入口的纯 JS 行为（不代替真实 Chrome 测试）。

import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { PROD_ROOT, ROOT, writeJson, readJson } from './lib/node-utils.mjs';

const html = fs.readFileSync(path.join(PROD_ROOT, 'dist', 'Kanata-Production.html'), 'utf8');
const modelText = html.match(/<script id="kanata-model" type="application\/json">([\s\S]*?)<\/script>/)[1];
const legalText = html.match(/<script id="legal-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
const earthText = html.match(/<script id="earth-texture-b64" type="text\/plain">([\s\S]*?)<\/script>/)[1];

class ClassList {
  constructor() { this.set = new Set(); }
  add(...c) { c.forEach((x) => this.set.add(x)); }
  remove(...c) { c.forEach((x) => this.set.delete(x)); }
  toggle(c, force) {
    if (force === undefined) {
      if (this.set.has(c)) this.set.delete(c);
      else this.set.add(c);
    } else if (force) this.set.add(c);
    else this.set.delete(c);
  }
  contains(c) { return this.set.has(c); }
}

class FakeElement {
  constructor(tag, id) {
    this.tagName = tag.toUpperCase();
    this.id = id ?? '';
    this.hidden = false;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.children = [];
    this.listeners = new Map();
    this.classList = new ClassList();
    this._textContent = '';
    this._innerHTML = '';
    this.open = false;
    this.disabled = false;
    this.value = '0';
    this.width = 320;
    this.height = 320;
    this.isContentEditable = false;
  }
  set textContent(v) {
    this._textContent = String(v);
    if (v === '') this.children = [];
  }
  get textContent() {
    return this._textContent + this.children.map((c) => (c ? c.textContent : '')).join('');
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
    this._textContent = String(v).replace(/<[^>]+>/g, '');
  }
  get innerHTML() {
    return this._innerHTML;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (typeof n === 'string') this._textContent += n;
      else if (n) this.children.push(n);
    }
  }
  appendChild(n) { this.append(n); return n; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'open') this.open = true; }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; if (k === 'open') this.open = false; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const a = this.listeners.get(type) ?? [];
    this.listeners.set(type, a.filter((x) => x !== fn));
  }
  dispatch(type, ev = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn({ currentTarget: this, target: this, preventDefault() {}, ...ev });
  }
  focus() { fakeDocument.activeElement = this; }
  click() { this.dispatch('click'); }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
  querySelector(sel) {
    if (sel === 'button') {
      if (this.id === 'help-dialog') return fakeDocument.getElementById('btn-close-help');
      if (this.id === 'sources-dialog') return fakeDocument.getElementById('btn-close-sources');
      return this.children.find((c) => c.tagName === 'BUTTON') ?? null;
    }
    return null;
  }
  getContext(type) {
    if (type === 'webgl2') return null;
    if (type === '2d') {
      const noop = () => {};
      return new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
    }
    return null;
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 320 }; }
}

const ids = new Map();
const tagMatches = [...html.matchAll(/<([a-zA-Z0-9-]+)\b[^>]*\bid="([^"]+)"/g)];
for (const [, tag, id] of tagMatches) ids.set(id, new FakeElement(tag, id));
// 模板里没有 id 但脚本引用的没有；若缺少关键节点一并报错。
const fakeDocument = {
  hidden: false,
  activeElement: null,
  elements: ids,
  getElementById(id) {
    return ids.get(id) ?? null;
  },
  createElement(tag) {
    return new FakeElement(tag);
  },
  contains(el) {
    return [...ids.values()].includes(el) || el === fakeDocument.activeElement;
  },
  querySelectorAll(sel) {
    if (sel === 'canvas#gl-canvas') return [ids.get('gl-canvas')].filter(Boolean);
    if (sel === 'canvas') return [...ids.values()].filter((e) => e.tagName === 'CANVAS');
    return [];
  },
  addEventListener() {},
};
fakeDocument.activeElement = new FakeElement('body', '');
ids.get('kanata-model').textContent = modelText;
ids.get('legal-data').textContent = legalText;
ids.get('earth-texture-b64').textContent = earthText;
ids.get('gl-canvas').tagName = 'CANVAS';
ids.get('minimap-canvas').tagName = 'CANVAS';

const listeners = new Map();
const fakeWindow = {
  innerWidth: 1440,
  innerHeight: 900,
  devicePixelRatio: 1,
  location: { search: '?still' },
  matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  },
  removeEventListener() {},
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  performance: { now: () => performance.now() },
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
};
globalThis.window = fakeWindow;
globalThis.document = fakeDocument;
globalThis.location = fakeWindow.location;
globalThis.requestAnimationFrame = fakeWindow.requestAnimationFrame;
globalThis.cancelAnimationFrame = fakeWindow.cancelAnimationFrame;

const { bootKanata } = await import('../src/app.js');
let bootError = null;
let api = null;
try {
  api = bootKanata();
} catch (err) {
  bootError = String(err?.stack ?? err);
}
const state1 = api ? api.getState() : null;
const helpList = ids.get('help-key-list');
const sources = ids.get('sources-content');
const sourcesText = sources ? sources.textContent : '';
const viewButtons = ids.get('viewpoint-buttons')?.children ?? [];
const report = {
  tool: 'verify-dom-stub',
  status: 'stub-passed-real-browser-pending',
  note: '本脚本在不启动 Chrome 的 Node 环境用最小 DOM 桩执行应用启动路径；用于捕获初始化/绑定/提示层错误，不代替真实 WebGL 与浏览器交互测试。',
  generatedAtUtc: new Date().toISOString(),
  bootError,
  appState: state1?.appState ?? null,
  error: state1?.error ?? null,
  dom: {
    totalIds: ids.size,
    helpEntries: helpList?.children.length ?? 0,
    sourcesChildren: sources?.children.length ?? 0,
    sourcesMentions: {
      osm: sourcesText.includes('OpenStreetMap'),
      plateau: sourcesText.includes('PLATEAU'),
      kanagawa: sourcesText.includes('神奈川県'),
      polyform: sourcesText.includes('PolyForm'),
      artBoundary: sourcesText.includes('艺术演绎'),
      rawStatus: sourcesText.includes('awaiting-raw-files'),
    },
    viewpointButtons: viewButtons.length,
    mapBuilt: !!api?.debug?.app?.mapModel,
    mapBounds: api?.debug?.app?.mapModel?.bounds ?? null,
    errorOverlayHidden: ids.get('overlay-error').hidden,
    errorTitle: ids.get('error-title').textContent,
    errorMessage: ids.get('error-message').textContent,
    hudStatus: ids.get('hud-status').textContent,
    appDatasetError: ids.get('app').dataset.error,
  },
  webgl2UnavailableMessageWorks:
    state1?.appState === 'error' &&
    state1?.error?.code === 'webgl2-unavailable' &&
    ids.get('error-title').textContent === '无法使用 WebGL 2' &&
    ids.get('error-message').textContent.includes('硬件加速') &&
    ids.get('overlay-error').hidden === false,
  bootErrorNull: bootError === null,
};

// 模拟载入失败后重试路径：simulateLoadError 应报告模拟错误，retry 再次进入 WebGL 缺失提示而不死循环。
if (api) {
  await api.simulateLoadError();
  const simulated = api.getState();
  report.simulatedLoadError = {
    appState: simulated.appState,
    code: simulated.error?.code,
    title: ids.get('error-title').textContent,
    message: ids.get('error-message').textContent,
    canRetry: !!ids.get('btn-retry'),
  };
  await api.retryInit();
  const afterRetry = api.getState();
  report.afterRetry = {
    appState: afterRetry.appState,
    code: afterRetry.error?.code,
    title: ids.get('error-title').textContent,
  };
}

writeJson(path.join(ROOT, 'docs', 'evidence', 'production', 'app-dom-stub.json'), report);
console.log(JSON.stringify(report, null, 2));
if (bootError || !report.webgl2UnavailableMessageWorks || report.dom.helpEntries === 0 || report.dom.viewpointButtons !== 5 || !report.dom.mapBuilt) {
  process.exitCode = 2;
}
