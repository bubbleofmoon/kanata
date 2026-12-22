// C14 · 多块流送控制逻辑（纯 JS，可在 Node 自动化与浏览器页面共用）。
// 只负责选块、远近切换、加载/卸载、失败/重试与资源计数；碰撞/地面高度来自独立地图函数。
export class StreamController {
  constructor({ chunks, mode = 'on-demand', loadChunk, groundAt, fullPackage = null, preloadMargin = 18, nearMargin = 4, onEvent = null }) {
    this.chunks = chunks;
    this.mode = mode;
    this.loadChunk = loadChunk;
    this.groundAt = groundAt;
    this.fullPackage = fullPackage;
    this.preloadMargin = preloadMargin;
    this.nearMargin = nearMargin;
    this.onEvent = onEvent;
    this.position = chunks[0]?.start ?? 0;
    this.active = new Set();
    this.loaded = {}; // id -> { far?, near? }
    this.loading = new Map(); // key -> true
    this.pending = new Map(); // key -> promise
    this.failed = new Map(); // key -> error
    this.everLoaded = new Set();
    this.reloadCount = 0;
    this.unloadCount = 0;
    this.bytesTransferred = 0;
    this.peakResidentBytes = 0;
    this.peakDisplayedBytes = 0;
    this.fullLoaded = false;
    this.fullPayload = null;
    this.pendingJump = null;
    this.waitingFor = null;
    this.hint = null;
    this.events = [];
    this.nearReplaceEvents = 0;
    this.lodSwitchEvents = 0;
    this.seamDefects = 0;
    this.fullPackageRequested = false;
  }
  emit(type, data = {}) {
    const ev = { type, t: roundMs(performance.now()), position: this.position, ...data };
    this.events.push(ev);
    this.onEvent?.(ev);
    return ev;
  }
  chunkAt(x) {
    return this.chunks.find((c) => x >= c.start && x <= c.end) || null;
  }
  desiredIds(x = this.position) {
    if (this.mode === 'full') return this.chunks.map((c) => c.id);
    if (this.mode === 'preload-all') return this.chunks.map((c) => c.id);
    const set = new Set(
      this.chunks
        .filter((c) => x >= c.start - this.preloadMargin && x <= c.end + this.preloadMargin)
        .map((c) => c.id)
    );
    if (this.pendingJump != null) {
      for (const c of this.chunks) {
        if (this.pendingJump >= c.start - this.preloadMargin && this.pendingJump <= c.end + this.preloadMargin) set.add(c.id);
      }
    }
    return [...set];
  }
  nearWanted(id, x = this.position) {
    const c = this.chunks.find((q) => q.id === id);
    if (!c) return false;
    return x >= c.start - this.nearMargin && x <= c.end + this.nearMargin;
  }
  displayedLodFor(id) {
    if (this.mode === 'full') return this.fullLoaded ? 'full' : null;
    const l = this.loaded[id];
    if (!l) return null;
    const nearWanted = this.nearWanted(id) || this.mode === 'preload-all' && this.nearWanted(id);
    if (nearWanted && l.near) return 'near';
    if (!nearWanted && l.far) return 'far';
    if (l.far) return 'far';
    if (l.near) return 'near';
    return null;
  }
  isUsable(id) {
    return this.displayedLodFor(id) != null;
  }
  chunkFailed(id) {
    for (const [key, err] of this.failed) if (key.startsWith(id + ':')) return err;
    return null;
  }
  request(id, lod) {
    const key = id + ':' + lod;
    if (this.mode === 'full') return;
    if (this.loaded[id]?.[lod] || this.loading.has(key) || this.failed.has(key)) return;
    this.loading.set(key, true);
    this.emit('load-request', { chunkId: id, lod });
    const p = Promise.resolve()
      .then(() => this.loadChunk(id, lod))
      .then((payload) => {
        this.loading.delete(key);
        if (!this.loaded[id]) this.loaded[id] = {};
        this.loaded[id][lod] = payload;
        this.bytesTransferred += payload.bytes || 0;
        if (!this.everLoaded.has(id)) this.everLoaded.add(id);
        this.emit('load-ready', { chunkId: id, lod, bytes: payload.bytes || 0 });
        this.afterChange();
      }, (err) => {
        this.loading.delete(key);
        const message = String(err?.message || err);
        this.failed.set(key, message);
        this.emit('load-failed', { chunkId: id, lod, error: message });
        this.afterChange();
      })
      .finally(() => {
        this.pending.delete(key);
      });
    this.pending.set(key, p);
  }
  afterChange() {
    // 记录远近切换/替换事件
    const prev = this._lastDisplayed || {};
    const next = {};
    for (const id of this.active) {
      const lod = this.displayedLodFor(id);
      if (lod) next[id] = lod;
    }
    for (const id of this.active) {
      const a = prev[id], b = next[id];
      if (a && b && a !== b) {
        this.lodSwitchEvents++;
        this.emit('lod-switch', { chunkId: id, from: a, to: b });
        if (a === 'far' && b === 'near') {
          this.nearReplaceEvents++;
          this.emit('near-replaces-far-after-ready', { chunkId: id });
        }
      }
    }
    this._lastDisplayed = next;
    // 自动完成等待中的跳转（仅在目标块可用后移动）
    if (this.pendingJump != null) {
      const dest = this.chunkAt(this.pendingJump);
      if (dest && this.isUsable(dest.id)) {
        const to = this.pendingJump;
        this.pendingJump = null;
        this.position = to;
        this.waitingFor = null;
        this.hint = null;
        this.emit('jump-complete', { to });
        this.refreshInternal();
      }
    }
    this.updateCounters();
  }
  updateCounters() {
    let resident = 0, displayed = 0, rTri = 0, dTri = 0, rVert = 0, dVert = 0;
    let duplicateIds = 0;
    const seen = new Set();
    if (this.mode === 'full') {
      if (this.fullPayload) {
        resident = displayed = this.fullPayload.bytes || 0;
        rTri = dTri = this.fullPayload.triangles || 0;
        rVert = dVert = this.fullPayload.vertices || 0;
        for (const id of this.fullPayload.objectIds || []) {
          if (seen.has(id)) duplicateIds++;
          seen.add(id);
        }
      }
    } else {
      for (const id of this.active) {
        const l = this.loaded[id];
        if (!l) continue;
        for (const lod of ['far', 'near']) {
          if (l[lod]) {
            resident += l[lod].bytes || 0;
            rTri += l[lod].triangles || 0;
            rVert += l[lod].vertices || 0;
          }
        }
        const dl = this.displayedLodFor(id);
        if (dl && l[dl]) {
          displayed += l[dl].bytes || 0;
          dTri += l[dl].triangles || 0;
          dVert += l[dl].vertices || 0;
          for (const oid of l[dl].objectIds || []) {
            if (seen.has(oid)) duplicateIds++;
            seen.add(oid);
          }
        }
      }
    }
    this.residentBytes = resident;
    this.displayedBytes = displayed;
    this.residentTriangles = rTri;
    this.displayedTriangles = dTri;
    this.residentVertices = rVert;
    this.displayedVertices = dVert;
    this.duplicateObjectIds = duplicateIds;
    this.visibleObjectCount = seen.size;
    this.peakResidentBytes = Math.max(this.peakResidentBytes, resident);
    this.peakDisplayedBytes = Math.max(this.peakDisplayedBytes, displayed);
  }
  refreshInternal() {
    if (this.mode === 'full') {
      this.active = new Set(this.chunks.map((c) => c.id));
      if (!this.fullPackageRequested) {
        this.fullPackageRequested = true;
        this.emit('load-request', { chunkId: 'full-package', lod: 'full' });
        const p = Promise.resolve()
          .then(() => this.fullPackage())
          .then((payload) => {
            this.fullLoaded = true;
            this.fullPayload = payload;
            this.bytesTransferred += payload.bytes || 0;
            this.emit('load-ready', { chunkId: 'full-package', lod: 'full', bytes: payload.bytes || 0 });
            this.afterChange();
          }, (err) => {
            this.failed.set('full-package:full', String(err?.message || err));
            this.emit('load-failed', { chunkId: 'full-package', lod: 'full', error: String(err?.message || err) });
            this.afterChange();
          })
          .finally(() => this.pending.delete('full-package:full'));
        this.pending.set('full-package:full', p);
      }
      this.updateCounters();
      return;
    }
    const desired = new Set(this.desiredIds(this.position));
    // 卸载不再需要的块
    for (const id of [...this.active]) {
      if (desired.has(id)) continue;
      const l = this.loaded[id];
      if (l) {
        for (const lod of ['far', 'near']) l[lod]?.dispose?.();
      }
      delete this.loaded[id];
      this.active.delete(id);
      this.unloadCount++;
      this.emit('unload-chunk', { chunkId: id, remainingResidentBytes: this.peakResidentBytes });
    }
    for (const id of desired) {
      if (!this.active.has(id)) {
        const had = this.everLoaded.has(id);
        this.active.add(id);
        if (had) this.reloadCount++;
        this.emit('activate-chunk', { chunkId: id, reload: had });
      }
      if (this.mode === 'preload-all') {
        this.request(id, 'far');
        this.request(id, 'near');
      } else {
        this.request(id, 'far');
        if (this.nearWanted(id, this.position)) this.request(id, 'near');
      }
    }
    // 显示 LOD：近块未就绪时保留已就绪远块，绝不先删旧网格
    const next = {};
    for (const id of this.active) {
      const lod = this.displayedLodFor(id);
      if (lod) next[id] = lod;
    }
    const prev = this._lastDisplayed || {};
    for (const id of this.active) {
      const a = prev[id], b = next[id];
      if (a && b && a !== b) {
        this.lodSwitchEvents++;
        this.emit('lod-switch', { chunkId: id, from: a, to: b });
        if (a === 'far' && b === 'near') {
          this.nearReplaceEvents++;
          this.emit('near-replaces-far-after-ready', { chunkId: id });
        }
      }
    }
    this._lastDisplayed = next;
    this.updateCounters();
  }
  refresh() {
    this.refreshInternal();
  }
  async start(x) {
    this.position = x;
    this.refreshInternal();
    if (this.mode === 'full') {
      await this.settle();
    } else {
      this.refreshInternal();
      const dest = this.chunkAt(x);
      if (dest) await this.waitForChunk(dest.id);
    }
    return this.state();
  }
  async waitForChunk(id) {
    let guard = 0;
    while (guard++ < 1000) {
      if (this.isUsable(id) || this.chunkFailed(id)) break;
      const ps = [...this.pending.entries()].filter(([k]) => k.startsWith(id + ':')).map(([, p]) => p);
      if (ps.length) {
        await Promise.race(ps);
        continue;
      }
      // 目标块 far/near 可能尚未请求，补一次
      this.refreshInternal();
      if (![...this.pending.keys()].some((k) => k.startsWith(id + ':'))) break;
    }
  }
  async settle() {
    let guard = 0;
    while (this.pending.size && guard++ < 2000) {
      await Promise.all([...this.pending.values()]);
    }
    return this.state();
  }
  tryMoveTo(x) {
    if (this.mode === 'full' && !this.fullLoaded) {
      this.waitingFor = 'full-package';
      this.hint = '等待整包加载完成';
      this.refreshInternal();
      return { moved: false, reason: 'waiting', waitingFor: 'full-package', hint: this.hint, position: this.position, y: this.groundAt(this.position) };
    }
    // 先按当前位置触发预取（例如接近边界时）
    this.refreshInternal();
    const dest = this.chunkAt(x);
    if (!dest) {
      return { moved: false, reason: 'out-of-range', hint: '超出路线分块范围', position: this.position, y: this.groundAt(this.position) };
    }
    if (this.mode !== 'full' && !this.isUsable(dest.id)) {
      this.waitingFor = dest.id;
      const fail = this.chunkFailed(dest.id);
      this.hint = fail ? `分块 ${dest.id} 加载失败，可重试` : `等待分块 ${dest.id} 就绪（边界提示）`;
      return {
        moved: false, reason: fail ? 'failed' : 'waiting', waitingFor: dest.id,
        failed: !!fail, error: fail || null, hint: this.hint,
        position: this.position, y: this.groundAt(this.position),
      };
    }
    const before = this.position;
    this.position = x;
    this.waitingFor = null;
    this.hint = null;
    this.emit('move', { from: before, to: x, chunkId: dest.id, lod: this.displayedLodFor(dest.id) });
    this.refreshInternal();
    return { moved: true, position: x, y: this.groundAt(x), chunkId: dest.id };
  }
  async stepToward(target, stepSize = 1.5) {
    const delta = target - this.position;
    if (Math.abs(delta) < 1e-9) return { moved: true, position: this.position, y: this.groundAt(this.position), arrived: true };
    const next = this.position + Math.sign(delta) * Math.min(stepSize, Math.abs(delta));
    let r = this.tryMoveTo(next);
    if (!r.moved && r.reason === 'waiting') {
      await this.waitForChunk(r.waitingFor);
      r = this.tryMoveTo(next);
    }
    r.arrived = Math.abs(r.position - target) < 1e-9;
    return r;
  }
  retryChunk(id) {
    for (const key of [...this.failed.keys()]) if (key.startsWith(id + ':')) this.failed.delete(key);
    this.waitingFor = null;
    this.hint = null;
    this.emit('retry-chunk', { chunkId: id });
    this.refreshInternal();
    return this.waitForChunk(id);
  }
  jumpTo(x) {
    const dest = this.chunkAt(x);
    if (!dest) return { jumped: false, reason: 'out-of-range', position: this.position };
    if (this.mode !== 'full' && !this.isUsable(dest.id)) {
      this.pendingJump = x;
      const fail = this.chunkFailed(dest.id);
      this.waitingFor = dest.id;
      this.hint = fail ? `分块 ${dest.id} 加载失败，可重试后再跳转` : `跳转等待分块 ${dest.id} 就绪`;
      this.refreshInternal();
      if (this.mode === 'full') this.waitingFor = 'full-package';
      if (this.isUsable(dest.id)) {
        const before = this.position;
        this.position = x;
        this.pendingJump = null;
        this.waitingFor = null;
        this.hint = null;
        this.emit('jump', { from: before, to: x, chunkId: dest.id });
        this.refreshInternal();
        return { jumped: true, position: x, y: this.groundAt(x), chunkId: dest.id };
      }
      return { jumped: false, reason: 'waiting', waitingFor: dest.id, hint: this.hint, position: this.position };
    }
    const before = this.position;
    this.position = x;
    this.pendingJump = null;
    this.waitingFor = null;
    this.hint = null;
    this.emit('jump', { from: before, to: x, chunkId: dest.id });
    this.refreshInternal();
    return { jumped: true, position: x, y: this.groundAt(x), chunkId: dest.id };
  }
  state() {
    this.updateCounters();
    const displayed = {};
    for (const id of this.active) {
      const lod = this.displayedLodFor(id);
      if (lod) displayed[id] = lod;
    }
    return {
      mode: this.mode,
      position: round2(this.position),
      y: round2(this.groundAt(this.position)),
      chunkId: this.chunkAt(this.position)?.id || null,
      activeChunkIds: [...this.active].sort(),
      displayedLodByChunk: displayed,
      loadedNearIds: Object.keys(this.loaded).filter((id) => this.loaded[id]?.near).sort(),
      loadedFarIds: Object.keys(this.loaded).filter((id) => this.loaded[id]?.far).sort(),
      failedChunks: [...new Set([...this.failed.keys()].map((k) => k.split(':')[0]))].sort(),
      waitingFor: this.waitingFor,
      hint: this.hint,
      pendingJump: this.pendingJump,
      bytesTransferred: this.bytesTransferred,
      residentBytes: this.residentBytes || 0,
      displayedBytes: this.displayedBytes || 0,
      peakResidentBytes: this.peakResidentBytes,
      peakDisplayedBytes: this.peakDisplayedBytes,
      residentTriangles: this.residentTriangles || 0,
      displayedTriangles: this.displayedTriangles || 0,
      residentVertices: this.residentVertices || 0,
      displayedVertices: this.displayedVertices || 0,
      visibleObjectCount: this.visibleObjectCount || 0,
      duplicateObjectIds: this.duplicateObjectIds || 0,
      unloadCount: this.unloadCount,
      reloadCount: this.reloadCount,
      nearReplaceEvents: this.nearReplaceEvents,
      lodSwitchEvents: this.lodSwitchEvents,
      eventsCount: this.events.length,
      pendingLoads: this.pending.size,
    };
  }
}
function roundMs(n) { return Number(n.toFixed(3)); }
function round2(n) { return Number(n.toFixed(3)); }
