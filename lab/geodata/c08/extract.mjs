// 自制栅格路口提取：颜色分类 → 形态学 → Zhang-Suen 细化 → 骨架拓扑 → 边界多边形。
// 仅用自制定位/像素样例；颜色分类针对自制图例，不代表真实地图截图的通用分割效果。

export function classifyRaster(data, w, h) {
  const masks = {
    road: new Uint8Array(w * h),
    building: new Uint8Array(w * h),
    tree: new Uint8Array(w * h),
    overlay: new Uint8Array(w * h),
  };
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = max - min;
    const isRoad = sat <= 24 && lum >= 76 && lum <= 160 && Math.abs(r - b) < 24;
    const isBuilding = r - b >= 45 && r > g + 15 && lum >= 45 && lum <= 190;
    const isTree = g - r >= 28 && g - b >= 18 && lum < 175;
    const isOverlay = lum >= 224 || lum <= 55;
    if (isRoad) masks.road[i] = 1;
    else if (isBuilding) masks.building[i] = 1;
    else if (isTree) masks.tree[i] = 1;
    else if (isOverlay) masks.overlay[i] = 1;
  }
  return masks;
}

function morph(mask, w, h, radius, dilate) {
  const out = new Uint8Array(w * h);
  const offsets = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++)
      if (dx * dx + dy * dy <= radius * radius + 1) offsets.push([dx, dy]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = dilate ? 0 : 1;
      for (const [dx, dy] of offsets) {
        const nx = x + dx, ny = y + dy;
        const m = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : mask[ny * w + nx];
        if (dilate && m) { v = 1; break; }
        if (!dilate && !m) { v = 0; break; }
      }
      out[y * w + x] = v;
    }
  return out;
}
export function cleanMask(mask, w, h) {
  let m = morph(morph(mask, w, h, 2, true), w, h, 2, false);
  m = morph(morph(m, w, h, 1, false), w, h, 1, true);
  return m;
}

export function thinZhangSuen(mask, w, h) {
  const img = Uint8Array.from(mask);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : img[y * w + x]);
  let changed = true, iter = 0;
  while (changed && iter++ < 80) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      const del = [];
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          if (!img[y * w + x]) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let A = 0;
          for (let k = 0; k < 8; k++) if (seq[k] === 0 && seq[k + 1] === 1) A++;
          if (A !== 1) continue;
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          del.push(y * w + x);
        }
      if (del.length) {
        changed = true;
        for (const idx of del) img[idx] = 0;
      }
    }
  }
  return img;
}

// 去掉细化后仍残留的 2 像素厚/阶梯冗余像素：仅当该像素的邻居彼此已连通时可删。
export function pruneSkeleton(skel, w, h) {
  const img = Uint8Array.from(skel);
  let changed = true, iter = 0;
  while (changed && iter++ < 80) {
    changed = false;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (!img[idx]) continue;
        const nb = neighbors(img, w, h, idx);
        if (nb.length < 2) continue;
        const seen = new Set([nb[0]]);
        const q = [nb[0]];
        while (q.length) {
          const cur = q.pop();
          const cx = cur % w, cy = Math.floor(cur / w);
          for (const n of nb) {
            if (seen.has(n)) continue;
            const nx = n % w, ny = Math.floor(n / w);
            if (Math.abs(nx - cx) <= 1 && Math.abs(ny - cy) <= 1) {
              seen.add(n);
              q.push(n);
            }
          }
        }
        if (seen.size === nb.length) {
          img[idx] = 0;
          changed = true;
        }
      }
  }
  return img;
}

const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
function neighbors(skel, w, h, idx) {
  const x = idx % w, y = Math.floor(idx / w), out = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h && skel[ny * w + nx]) out.push(ny * w + nx);
  }
  return out;
}

export function skeletonGraph(skel, w, h) {
  const deg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (skel[i]) deg[i] = neighbors(skel, w, h, i).length;
  // 节点像素簇（度 != 2）
  const clusterOf = new Int32Array(w * h).fill(-1);
  const clusters = [];
  for (let i = 0; i < w * h; i++) {
    if (!skel[i] || deg[i] === 2 || clusterOf[i] >= 0) continue;
    const id = clusters.length;
    const stack = [i], pixels = [];
    clusterOf[i] = id;
    while (stack.length) {
      const p = stack.pop();
      pixels.push(p);
      const px = p % w, py = Math.floor(p / w);
      for (const [dx, dy] of DIRS) {
        const nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (skel[q] && deg[q] !== 2 && clusterOf[q] < 0) {
          clusterOf[q] = id;
          stack.push(q);
        }
      }
    }
    const cx = pixels.reduce((s, p) => s + (p % w), 0) / pixels.length;
    const cy = pixels.reduce((s, p) => s + Math.floor(p / w), 0) / pixels.length;
    clusters.push({ id, pixels, cx, cy, degree: 0 });
  }
  const visited2 = new Uint8Array(w * h);
  const edges = [];
  const addEdge = (a, b, pixels) => {
    const direct = Math.hypot(clusters[a].cx - clusters[b].cx, clusters[a].cy - clusters[b].cy);
    const length = pixels.length ? pixels.length : Math.round(direct);
    edges.push({ id: 'edge-' + (edges.length + 1), a, b, pixels: pixels.map((idx) => [idx % w, Math.floor(idx / w)]), length });
  };
  for (const c of clusters) {
    for (const p of c.pixels) {
      const px = p % w, py = Math.floor(p / w);
      for (const [dx, dy] of DIRS) {
        const nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!skel[q]) continue;
        if (clusterOf[q] >= 0) {
          if (clusterOf[q] !== c.id && c.id < clusterOf[q]) {
            // 直接相邻节点簇（短连接）
            const exists = edges.some((e) => (e.a === c.id && e.b === clusterOf[q]) || (e.a === clusterOf[q] && e.b === c.id));
            if (!exists) addEdge(c.id, clusterOf[q], [p, q]);
          }
          continue;
        }
        if (visited2[q]) continue;
        const path = [p];
        let prev = p, cur = q;
        visited2[q] = 1;
        let guard = 0, endCluster = -1;
        while (guard++ < 20000) {
          path.push(cur);
          if (clusterOf[cur] >= 0) { endCluster = clusterOf[cur]; break; }
          const nbs = neighbors(skel, w, h, cur).filter((n) => n !== prev && clusterOf[n] < 0);
          const nodeNb = neighbors(skel, w, h, cur).find((n) => clusterOf[n] >= 0 && n !== prev);
          if (nodeNb != null) {
            path.push(nodeNb);
            endCluster = clusterOf[nodeNb];
            break;
          }
          const next = nbs.find((n) => !visited2[n]);
          if (next == null) break;
          visited2[next] = 1;
          prev = cur;
          cur = next;
        }
        if (endCluster >= 0 && endCluster !== c.id) addEdge(c.id, endCluster, path);
      }
    }
  }
  // 纯环（所有像素度 2，无节点）
  for (let i = 0; i < w * h; i++) {
    if (!skel[i] || deg[i] !== 2 || visited2[i]) continue;
    const path = [i];
    visited2[i] = 1;
    let prev = -1, cur = i, guard = 0;
    while (guard++ < 20000) {
      const nbs = neighbors(skel, w, h, cur).filter((n) => n !== prev);
      const next = nbs.find((n) => !visited2[n]);
      if (next == null) break;
      visited2[next] = 1;
      path.push(next);
      prev = cur;
      cur = next;
      if (cur === i) break;
    }
    clusters.push({ id: clusters.length, pixels: [i], cx: i % w, cy: Math.floor(i / w), degree: 2 });
    edges.push({ id: 'edge-' + (edges.length + 1), a: clusters.length - 1, b: clusters.length - 1, pixels: path.map((idx) => [idx % w, Math.floor(idx / w)]), length: path.length });
  }
  // 去掉极短毛刺（端点且长度 < 10，不在图边）
  const recomputeDegrees = () => {
    for (const c of clusters) c.degree = 0;
    for (const e of edges) {
      if (e.removed) continue;
      if (e.a !== e.b) { clusters[e.a].degree++; clusters[e.b].degree++; }
      else clusters[e.a].degree += 2;
    }
  };
  recomputeDegrees();
  for (const e of edges) {
    if (e.removed) continue;
    if (e.length >= 10) continue;
    const a = clusters[e.a], b = clusters[e.b];
    const nearBorder = (c) => c.cx < 4 || c.cy < 4 || c.cx > w - 5 || c.cy > h - 5;
    if ((a.degree === 1 && !nearBorder(a)) || (b.degree === 1 && !nearBorder(b))) {
      e.removed = true;
      recomputeDegrees();
    }
  }
  return { clusters, edges: edges.filter((e) => !e.removed), deg };
}

// 将度数为 2 的伪节点合并成一条边，保留真实端点与 >=3 的岔口。
export function simplifyGraph(graph, w, h) {
  const clusters = graph.clusters.map((c) => ({ ...c, pixels: [...c.pixels] }));
  let edges = graph.edges.map((e) => ({ ...e, removed: false, pixels: e.pixels.map((p) => [...p]) }));
  const active = new Set(clusters.map((c) => c.id));
  const recompute = () => {
    for (const c of clusters) c.degree = 0;
    for (const e of edges) {
      if (e.removed) continue;
      if (e.a === e.b) clusters.find((c) => c.id === e.a).degree += 2;
      else {
        const a = clusters.find((c) => c.id === e.a), b = clusters.find((c) => c.id === e.b);
        if (a) a.degree++;
        if (b) b.degree++;
      }
    }
  };
  let changed = true;
  while (changed) {
    changed = false;
    recompute();
    for (const c of clusters) {
      if (!active.has(c.id) || c.degree !== 2) continue;
      const inc = edges.filter((e) => !e.removed && (e.a === c.id || e.b === c.id));
      if (inc.length !== 2 || inc[0] === inc[1]) continue;
      const [e1, e2] = inc;
      if (e1.a === e1.b || e2.a === e2.b) continue;
      const o1 = e1.a === c.id ? e1.b : e1.a;
      const o2 = e2.a === c.id ? e2.b : e2.a;
      if (o1 === c.id || o2 === c.id) continue;
      const p1 = e1.pixels.map((p) => [...p]);
      if (e1.a === c.id) p1.reverse();
      const p2 = e2.pixels.map((p) => [...p]);
      if (e2.b === c.id) p2.reverse();
      e1.removed = true;
      e2.removed = true;
      edges.push({ id: e1.id, a: o1, b: o2, pixels: [...p1, ...p2], length: p1.length + p2.length, removed: false });
      active.delete(c.id);
      changed = true;
      break;
    }
  }
  recompute();
  // 去掉度为 0 的伪节点（保留端点度 1）
  for (const c of clusters) if (c.degree === 0) active.delete(c.id);
  const kept = clusters.filter((c) => active.has(c.id));
  const remap = new Map();
  kept.forEach((c, i) => remap.set(c.id, i));
  for (const c of kept) c.id = remap.get(c.id);
  const keptEdges = edges.filter((e) => !e.removed);
  for (const e of keptEdges) {
    e.a = remap.get(e.a);
    e.b = remap.get(e.b);
  }
  return { clusters: kept, edges: keptEdges };
}

function pointLineDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
export function rdp(points, eps) {
  if (points.length <= 2) return points.slice();
  let maxD = -1, idx = 0;
  const a = points[0], b = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointLineDistance(points[i][0], points[i][1], a[0], a[1], b[0], b[1]);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD <= eps) return [a, b];
  return [...rdp(points.slice(0, idx + 1), eps).slice(0, -1), ...rdp(points.slice(idx), eps)];
}
export function simplifyClosed(points, eps) {
  if (points.length <= 4) return points;
  let far = 1, maxD = -1;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > maxD) { maxD = d; far = i; }
  }
  const a = rdp(points.slice(0, far + 1), eps);
  const b = rdp([...points.slice(far), points[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// 从二值掩码提取每个连通块的外边界与院落空洞（像素边链）。
export function boundaryLoops(mask, w, h) {
  const edgeMap = new Map();
  const add = (x1, y1, x2, y2) => {
    const k = x1 + ',' + y1;
    if (!edgeMap.has(k)) edgeMap.set(k, []);
    edgeMap.get(k).push([x2, y2]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const fg = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && mask[yy * w + xx];
      if (!fg(x, y - 1)) add(x, y, x + 1, y);
      if (!fg(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!fg(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!fg(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops = [];
  while (edgeMap.size) {
    const startKey = edgeMap.keys().next().value;
    let [sx, sy] = startKey.split(',').map(Number);
    let cx = sx, cy = sy;
    const pts = [];
    let guard = 0;
    while (guard++ < 100000) {
      const k = cx + ',' + cy;
      const list = edgeMap.get(k);
      if (!list || !list.length) break;
      const [nx, ny] = list.pop();
      if (!list.length) edgeMap.delete(k);
      pts.push([cx, cy]);
      cx = nx; cy = ny;
      if (cx === sx && cy === sy) break;
    }
    if (pts.length >= 4) {
      let area = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        area += p[0] * q[1] - q[0] * p[1];
      }
      const simplified = simplifyClosed(pts, 1.6);
      loops.push({ points: simplified, rawPoints: pts, areaPx2: Math.abs(area) / 2 });
    }
  }
  loops.sort((a, b) => b.areaPx2 - a.areaPx2);
  return loops;
}
export function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function polygonCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return [cx / (3 * a), cy / (3 * a)];
}
