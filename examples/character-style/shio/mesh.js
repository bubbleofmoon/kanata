// Coordinates in the pattern are centimetres, +Y up, +Z forward. The rig uses metres.
import * as T from 'three';
export const { sin, cos, PI, sqrt, abs, pow, exp, max, min } = Math;
export const TAU = 2 * PI,
  clamp = (x) => Math.max(0, Math.min(1, x)),
  mix = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, x) {
  const s = clamp((x - a) / (b - a));
  return s * s * (3 - 2 * s);
}
export const V = (...args) => new T.Vector3(...args);
// Compress the fitted jacket and shoulder width in the pattern and in the bind pose.
function frameX(x, y) {
  const amount = smooth(82, 115, y) * smooth(150, 140, y);
  return x * (1 - 0.106 * amount);
}
const cache = new Map();
export function c(value) {
  if (value?.isColor) return value;
  if (!cache.has(value)) cache.set(value, new T.Color(value));
  return cache.get(value);
}
export const tint = (v, a) => c(v).clone().multiplyScalar(a);
export const blend = (v, w, t) => c(v).clone().lerp(c(w), clamp(t));
export function sample(rows, t) {
  const k = clamp(t) * (rows.length - 1),
    i = Math.min(rows.length - 2, Math.floor(k));
  const a = rows[Math.max(0, i - 1)],
    b = rows[i],
    d = rows[i + 1],
    e = rows[Math.min(rows.length - 1, i + 2)],
    s = k - i;
  return b.map(
    (z, n) =>
      z + 0.5 * s * (d[n] - a[n] + s * (2 * a[n] - 5 * z + 4 * d[n] - e[n] + s * (-a[n] + 3 * z - 3 * d[n] + e[n])))
  );
}
export const between = (bone1, bone2, value) => [bone1, bone2, clamp(value)];
export function pin(pivot, child, y, at, span) {
  return between(pivot, child, smooth(at - span, at + span, y));
}
export class Tailor {
  constructor() {
    this.root = new T.Group();
    this.root.name = 'Shio';
    this.bones = [];
    this.nodes = {};
    this.materials = new Map();
    this.parts = new Map();
  }
  bone(name, parent, x, y, z = 0) {
    const b = new T.Bone();
    b.name = name;
    const base = parent ? this.nodes[parent] : this.root;
    if (!base) throw Error('Unknown parent ' + parent);
    x = frameX(x, y);
    b.position.set(x, y, z).multiplyScalar(0.01);
    if (parent) b.position.sub(base.origin);
    b.origin = V(x, y, z).multiplyScalar(0.01);
    base.add(b);
    b.idx = this.bones.length;
    this.nodes[name] = b;
    this.bones.push(b);
    return b;
  }
  // Each named material produces one skinned draw. Colour variations live on the vertices.
  surface(label, role, extras = {}) {
    const { flat = false, two = false, outlines = true, cast = true, receive = true, ...custom } = extras;
    const spec = flat ? new T.MeshBasicMaterial() : new T.MeshStandardMaterial({ roughness: 0.78 });
    spec.setValues({ vertexColors: true, side: two ? T.DoubleSide : T.FrontSide, ...custom });
    spec.name = label;
    spec.userData.characterRole = role;
    const bucket = { label, spec, role, outlines, cast, receive, p: [], col: [], uv: [], j: [], w: [], tri: [] };
    this.materials.set(label, bucket);
    return bucket;
  }
  point(m, b, x, y, z, col, u = 0, v = 0) {
    const a = c(col);
    m.p.push(frameX(x, y) * 0.01, y * 0.01, z * 0.01);
    m.col.push(a.r, a.g, a.b);
    m.uv.push(u, v);
    if (typeof b === 'string') {
      m.j.push(this.nodes[b].idx, 0, 0, 0);
      m.w.push(1, 0, 0, 0);
    } else {
      const [b0, b1, t] = b;
      if (t < 1e-6 || t > 1 - 1e-6) {
        m.j.push(this.nodes[t < 0.5 ? b0 : b1].idx, 0, 0, 0);
        m.w.push(1, 0, 0, 0);
      } else {
        m.j.push(this.nodes[b0].idx, this.nodes[b1].idx, 0, 0);
        m.w.push(1 - t, t, 0, 0);
      }
    }
  }
  grid(m, b, n, k, fn, wrap = false, reverse = false) {
    const first = m.p.length / 3,
      stride = wrap ? n : n + 1;
    for (let j = 0; j <= k; j++)
      for (let i = 0; i < stride; i++) {
        const u = i / n,
          v = j / k;
        const [x, y, z, color, bone = b, tx = u, ty = v] = fn(u, v);
        this.point(m, bone, x, y, z, color, tx, ty);
      }
    for (let j = 0; j < k; j++)
      for (let i = 0; i < n; i++) {
        const a = first + j * stride + i,
          q = first + j * stride + ((i + 1) % stride),
          r = q + stride,
          s = a + stride;
        if (!reverse) m.tri.push(a, q, s, q, r, s);
        else m.tri.push(a, s, q, q, s, r);
      }
  }
  // The section table is ordered bottom to top. A warp can sculpt the hem or smooth the weights.
  loft(m, b, col, rows, { n = 32, k = (rows.length - 1) * 3, warp = null } = {}) {
    this.grid(
      m,
      b,
      n,
      k,
      (u, v) => {
        const a = u * TAU,
          [y, r, d, x = 0, z = 0] = sample(rows, v);
        const px = x + sin(a) * max(0.008, r),
          pz = z + cos(a) * max(0.008, d);
        return warp ? warp(px, y, pz, a, v, u, x, z) : [px, y, pz, col];
      },
      true
    );
  }
  egg(m, b, col, x, y, z, rx, ry, rz, n = 16, angle = 0) {
    if (rx < 0.37 && ry < 0.37 && rz < 0.37) n = 5;
    this.grid(
      m,
      b,
      n,
      Math.max(3, Math.ceil(n * 0.53)),
      (u, v) => {
        const a = u * TAU,
          h = (v - 0.5) * (PI - 0.003),
          xx = rx * sin(a) * cos(h),
          yy = ry * sin(h);
        return [
          x + xx * cos(angle) - yy * sin(angle),
          y + xx * sin(angle) + yy * cos(angle),
          z + rz * cos(a) * cos(h),
          col,
        ];
      },
      true
    );
  }
  // Sweep an oval cross-section around a spatial spline using a transported local frame.
  cord(
    m,
    b,
    col,
    rows,
    r = 0.16,
    { n = 7, k = 4 * (rows.length - 1), thin = 1, vector = [0, 0, 1], shade = null } = {}
  ) {
    let h, side, up, prev;
    if (m.role === 'metal' && r <= 0.21) {
      n = 5;
      k = Math.max(4, Math.floor(k * 0.72));
    }
    this.grid(
      m,
      b,
      n,
      k,
      (u, t) => {
        if (!u) {
          h = sample(rows, t);
          const d = V(...sample(rows, t + 0.001))
            .sub(V(...sample(rows, t - 0.001)))
            .normalize();
          side = prev ? prev.clone().addScaledVector(d, -prev.dot(d)) : V(...vector).cross(d);
          if (side.lengthSq() < 0.00001) side = V(0, 1, 0).cross(d);
          if (side.lengthSq() < 0.00001) side = V(1, 0, 0).cross(d);
          side.normalize();
          up = d.clone().cross(side).normalize();
          prev = side;
        }
        const s = max(0.005, h[3] ?? r),
          offset = side
            .clone()
            .multiplyScalar(cos(u * TAU) * s)
            .addScaledVector(up, sin(u * TAU) * s * thin);
        const x = h[0] + offset.x,
          y = h[1] + offset.y,
          z = h[2] + offset.z;
        return [x, y, z, shade ? shade(u, t) : col, typeof b === 'function' ? b(t, x, y, z) : b];
      },
      true
    );
  }
  band(m, b, col, rows, { k = 4 * (rows.length - 1), n = 4, bow = 0, shade = null } = {}) {
    // Each row contains two endpoints. Useful for bias tape, embroidered insets and coat panels.
    this.grid(m, b, n, k, (u, t) => {
      const [x0, y0, z0, x1, y1, z1] = sample(rows, t);
      return [
        mix(x0, x1, u),
        mix(y0, y1, u),
        mix(z0, z1, u) + bow * sin(PI * u),
        shade ? shade(u, t) : col,
        typeof b === 'function' ? b(u, t) : b,
      ];
    });
  }
  build() {
    this.root.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(this.bones);
    for (const m of this.materials.values()) {
      if (!m.p.length) continue;
      if (!m.p.every(Number.isFinite) || !m.col.every(Number.isFinite) || !m.w.every(Number.isFinite))
        throw Error('Invalid surface ' + m.label);
      const g = new T.BufferGeometry();
      for (const [key, buffer, size] of [
        ['position', m.p, 3],
        ['color', m.col, 3],
        ['uv', m.uv, 2],
        ['skinWeight', m.w, 4],
      ])
        g.setAttribute(key, new T.Float32BufferAttribute(buffer, size));
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(m.j, 4));
      g.setIndex(m.tri);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      // Blend the normals near the parting. A continuous crown lets the key light
      // travel over many separate strands without producing flat patches.
      if (m.role === 'hair') {
        const normals = g.getAttribute('normal'),
          positions = g.getAttribute('position');
        const v = V(),
          cap = V();
        for (let i = 0; i < positions.count; i++) {
          cap.fromBufferAttribute(positions, i);
          const amount = 0.66 * smooth(1.648, 1.744, cap.y);
          if (amount < 0.001) continue;
          cap.y -= 1.626;
          cap.z += 0.006;
          cap.normalize();
          v.fromBufferAttribute(normals, i).lerp(cap, amount).normalize();
          normals.setXYZ(i, v.x, v.y, v.z);
        }
      }
      if (m.shapes) {
        g.morphTargetsRelative = true;
        g.morphAttributes.position = Object.entries(m.shapes).map(([key, fn]) => {
          const delta = new Float32Array(m.p.length);
          for (let offset = 0; offset < m.p.length; offset += 3) {
            const effect = fn(m.p[offset] * 100, m.p[offset + 1] * 100, m.p[offset + 2] * 100, offset / 3);
            if (effect)
              delta.set(
                effect.map((x) => x * 0.01),
                offset
              );
          }
          if (!delta.every(Number.isFinite)) throw Error('Invalid expression ' + key);
          const attr = new T.BufferAttribute(delta, 3);
          attr.name = key;
          return attr;
        });
      }
      const mesh = new T.SkinnedMesh(g, m.spec);
      mesh.bind(skeleton);
      mesh.frustumCulled = false;
      mesh.name = 'ShioPart' + m.label.slice(0, 2);
      if (m.shapes) mesh.updateMorphTargets();
      mesh.castShadow = m.cast;
      mesh.receiveShadow = m.receive;
      mesh.userData = {
        characterRole: m.role,
        noOutline: !m.outlines,
        kanataCastShadow: m.cast,
        kanataReceiveShadow: m.receive,
      };
      this.root.add(mesh);
      this.parts.set(m.label, mesh);
    }
    return this.root;
  }
}
