import * as T from 'three';

export const PI = Math.PI,
  TAU = PI * 2,
  { sin, cos, sqrt } = Math;
export const V = (x, y, z) => new T.Vector3(x, y, z);
export function rng(n) {
  return (min = 0, max = 1) => {
    n = (Math.imul(1664525, n) + 1013904223) | 0;
    return min + (max - min) * ((n >>> 0) / 4294967296);
  };
}
export const pick = (rand, list) => list[Math.floor(rand(0, list.length))];
export function tint(c, k) {
  const t = (i) => Math.min(255, Math.max(0, Math.round(((c >> i) & 255) * k)));
  return (t(16) << 16) | (t(8) << 8) | t(0);
}

// The canvas atlas is shared by all lettering, illustrations and flower clusters.
// Leave a gutter around each rectangle so the smaller mip levels stay independent.
export class Atlas {
  constructor(size = 4096) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.x = 0;
    this.y = 0;
    this.row = 0;
    this.cache = new Map();
    this.texture = new T.CanvasTexture(this.canvas);
    this.texture.anisotropy = 4;
  }
  draw(key, w, h, fn) {
    if (this.cache.has(key)) return this.cache.get(key);
    const pad = 6,
      s = this.size;
    if (this.x + w + pad * 2 > s) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h + pad * 2 > s) throw Error('Art atlas full: ' + key);
    const x = this.x + pad,
      y = this.y + pad,
      g = this.ctx;
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    fn(g, w, h);
    g.restore();
    const rect = [(x + 0.6) / s, 1 - (y + h - 0.6) / s, (x + w - 0.6) / s, 1 - (y + 0.6) / s];
    this.cache.set(key, rect);
    this.x += w + pad * 2;
    this.row = Math.max(this.row, h + pad * 2);
    return rect;
  }
}

const cube = new T.BoxGeometry(1, 1, 1);
const card = new T.PlaneGeometry(1, 1);
const models = new Map();
function model(name, create) {
  if (!models.has(name)) models.set(name, create());
  return models.get(name);
}
const AY = V(0, 1, 0);
const p = V(),
  n = V(),
  world = new T.Matrix4(),
  mat3 = new T.Matrix3(),
  local = new T.Matrix4();
const q = new T.Quaternion(),
  euler = new T.Euler(),
  scale = V(),
  delta = V(),
  center = V();
const ids = [0, 1, 2, 0, 2, 3];

// Geometry is built once in spatial batches. A material code in the vertex
// stream keeps all solid colors and atlas cutouts in the same draw call.
class Batch {
  positions = [];
  normals = [];
  colors = [];
  uvs = [];
  params = [];
  indices = [];
  put(x, y, z, nx, ny, nz, c, tx, ty, mode, motion) {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.colors.push((c >> 16) & 255, (c >> 8) & 255, c & 255);
    this.uvs.push(tx, ty);
    this.params.push(mode, motion);
  }
  finish() {
    const g = new T.BufferGeometry();
    const add = (key, a, s) => g.setAttribute(key, new T.Float32BufferAttribute(a, s));
    add('position', this.positions, 3);
    add('normal', this.normals, 3);
    g.setAttribute('pigment', new T.Uint8BufferAttribute(this.colors, 3, true));
    add('uv', this.uvs, 2);
    add('ink', this.params, 2);
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

export class Painter {
  constructor(art, materials, root) {
    this.art = art;
    this.materials = materials;
    this.root = root;
    this.frame = new T.Matrix4();
    this.batches = new Map();
    this.wiggle = 0;
    this.blocks = [];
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
    return V(x, y, z).applyMatrix4(this.frame);
  }
  block(x, z, w, d) {
    const v = this.point(x, 0, z),
      a = this.frame.elements;
    const c = a[0],
      s = a[8];
    this.blocks.push({ x: v.x, z: v.z, w: w * 0.5, d: d * 0.5, c, s });
  }
  circle(x, z, r) {
    const v = this.point(x, 0, z);
    this.blocks.push({ x: v.x, z: v.z, r });
  }
  batch(k) {
    if (!this.batches.has(k)) this.batches.set(k, new Batch());
    return this.batches.get(k);
  }
  flush(name = this.zone, root = this.root) {
    for (const [key, b] of this.batches) {
      const mesh = new T.Mesh(b.finish(), this.materials[key]);
      mesh.name = name + '/' + key;
      mesh.renderOrder = key === 'glass' ? 4 : key === 'shade' ? 2 : 0;
      mesh.userData.layer = key;
      root.add(mesh);
    }
    this.batches.clear();
  }
  mesh(geo, x, y, z, w, h, d, c, rot, tex, mode = 0, layer = 'paint') {
    const b = this.batch(layer);
    if (rot?.isQuaternion) q.copy(rot);
    else if (rot) q.setFromEuler(euler.set(rot[0], rot[1], rot[2], 'YXZ'));
    else q.identity();
    world.multiplyMatrices(this.frame, local.compose(center.set(x, y, z), q, scale.set(w, h, d)));
    mat3.getNormalMatrix(world);
    const { position, normal, uv } = geo.attributes,
      ix = geo.index?.array,
      base = b.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(world);
      n.fromBufferAttribute(normal, i).applyMatrix3(mat3).normalize();
      let u = uv.getX(i),
        v = uv.getY(i);
      if (tex) {
        u = tex[0] + u * (tex[2] - tex[0]);
        v = tex[1] + v * (tex[3] - tex[1]);
      }
      b.put(p.x, p.y, p.z, n.x, n.y, n.z, c, u, v, mode, this.wiggle);
    }
    if (ix) for (let i = 0; i < ix.length; i++) b.indices.push(base + ix[i]);
    else for (let i = 0; i < position.count; i++) b.indices.push(base + i);
  }
  box(x, y, z, w, h, d, c, rot, mode = 0) {
    this.mesh(cube, x, y, z, w, h, d, c, rot, null, mode);
  }
  plane(x, y, z, w, h, c, rot, tex, mode = tex ? 1 : 0, layer = 'paint') {
    this.mesh(card, x, y, z, w, h, 1, c, rot, tex, mode, layer);
  }
  face(x, y, z, w, h, tex, c = 0xffffff, mode = 1) {
    this.plane(x, y, z, w, h, c, null, tex, mode);
  }
  ground(x, y, z, w, d, c, tex, yaw = 0, mode = tex ? 1 : 0) {
    this.plane(x, y, z, w, d, c, [-PI / 2, yaw, 0], tex, mode);
  }
  glass(x, y, z, w, h, rot) {
    this.plane(x, y, z, w, h, 0xbadfeb, rot, null, 0, 'glass');
  }
  shade(x, y, z, w, d, strength = 0.48, yaw = 0) {
    this.plane(x, y, z, w, d, tint(0xffffff, strength), [-PI / 2, yaw, 0], null, 0, 'shade');
  }
  tri(a, b, c, color) {
    const norm = V()
      .subVectors(V(...b), V(...a))
      .cross(V().subVectors(V(...c), V(...a)))
      .normalize();
    const t = this.batch('paint'),
      base = t.positions.length / 3;
    n.copy(norm).transformDirection(this.frame);
    for (const v of [a, b, c]) {
      p.set(...v).applyMatrix4(this.frame);
      t.put(p.x, p.y, p.z, n.x, n.y, n.z, color, 0, 0, 0, this.wiggle);
    }
    t.indices.push(base, base + 1, base + 2);
  }
  quad(a, b, c, d, color, mode = 0, tex = null) {
    const norm = V()
      .subVectors(V(...b), V(...a))
      .cross(V().subVectors(V(...c), V(...a)))
      .normalize();
    const t = this.batch('paint'),
      base = t.positions.length / 3;
    n.copy(norm).transformDirection(this.frame);
    const vs = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      p.set(...vs[i]).applyMatrix4(this.frame);
      const uv = tex || [0, 0, 1, 1];
      t.put(
        p.x,
        p.y,
        p.z,
        n.x,
        n.y,
        n.z,
        Array.isArray(color) ? color[i] : color,
        uv[i === 1 || i === 2 ? 2 : 0],
        uv[i >= 2 ? 3 : 1],
        mode,
        this.wiggle
      );
    }
    for (const j of ids) t.indices.push(base + j);
  }
  cyl(x, y, z, r, h, c, sides = 10, rot, ratio = 1, mode = 0) {
    const geo = model('c' + sides + '/' + ratio, () => new T.CylinderGeometry(ratio, 1, 1, sides));
    this.mesh(geo, x, y, z, r, h, r, c, rot, null, mode);
  }
  ball(x, y, z, w, h, d, c, seg = 8, rot, mode = 0) {
    this.mesh(
      model('b' + seg, () => new T.SphereGeometry(1, seg, Math.max(4, seg >> 1))),
      x,
      y,
      z,
      w,
      h,
      d,
      c,
      rot,
      null,
      mode
    );
  }
  ring(x, y, z, r, t, c, rot, seg = 24) {
    const ratio = Math.round((t / r) * 1000) / 1000;
    this.mesh(
      model('t' + ratio + '/' + seg, () => new T.TorusGeometry(1, ratio, 6, seg)),
      x,
      y,
      z,
      r,
      r,
      r,
      c,
      rot
    );
  }
  rod(a, b, r, c, sides = 6, end = 1, mode = 0) {
    const len = delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).length();
    if (len < 0.00001) return;
    q.setFromUnitVectors(AY, delta.normalize());
    const geo = model('r' + sides + '/' + end, () => new T.CylinderGeometry(end, 1, 1, sides, 1, true));
    this.mesh(geo, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, len, r, c, q, null, mode);
  }
  beam(a, b, w, d, c, mode = 0) {
    const len = delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).length();
    q.setFromUnitVectors(AY, delta.normalize());
    this.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, c, q, mode);
  }
  pipe(path, r, c, sides = 6) {
    for (let i = 1; i < path.length; i++) this.rod(path[i - 1], path[i], r, c, sides);
  }
  wire(a, b, sag, r = 0.012, c = 0x393745, count = 12) {
    let pt = a;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const next = a.map((v, j) => v + (b[j] - v) * t - (j === 1 ? 4 * sag * t * (1 - t) : 0));
      this.rod(pt, next, r, c, 4);
      pt = next;
    }
  }
}
