import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export const { sin, cos, sqrt, PI } = Math,
  TAU = PI * 2;
export const v = (x, y, z) => new T.Vector3(x, y, z);
export const color = (c) => new T.Color(c);
const materials = new Map();

export function paint(c) {
  if (c?.isMaterial) return c;
  if (materials.has(c)) return materials.get(c);
  const m = new T.MeshStandardMaterial({ color: c, roughness: 0.69 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
     float edgeFacing=1.-abs(dot(normalize(vViewPosition),normal));
     float contour=smoothstep(.78,.955,edgeFacing);
     float rimLight=pow(max(edgeFacing,0.),3.5)*max(0.,dot(normal,normalize(vec3(.35,.38,.3))));
     outgoingLight=mix(outgoingLight,vec3(.035,.025,.041),.26*contour);
     outgoingLight+=vec3(.33,.35,.41)*rimLight;
     #include <opaque_fragment>
  `
    );
  };
  materials.set(c, m);
  return m;
}
export function fabric(c, side = T.DoubleSide) {
  return new T.MeshStandardMaterial({ color: c, side, roughness: 0.76 });
}
export const flat = (c) => new T.MeshBasicMaterial({ color: c, side: T.DoubleSide });
export const metal = (c) => new T.MeshStandardMaterial({ color: c, metalness: 0.5, roughness: 0.28 });
export function group(p, x = 0, y = 0, z = 0) {
  const o = new T.Group();
  o.position.set(x, y, z);
  p.add(o);
  return o;
}
export function mesh(p, g, c, x = 0, y = 0, z = 0, name) {
  const o = new T.Mesh(g, paint(c));
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  o.name = name || '';
  if (name) o.userData.stretch = name;
  p.add(o);
  return o;
}
export function oval(p, c, x, y, z, rx, ry, rz, name) {
  const g = new T.SphereGeometry(1, 32, 20);
  g.scale(rx, ry, rz);
  return mesh(p, g, c, x, y, z, name);
}
export function box(p, c, x, y, z, w, h, d, r = 0.002) {
  return mesh(
    p,
    r > 0
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(w * 0.48, h * 0.48, d * 0.48, r))
      : new T.BoxGeometry(w, h, d),
    c,
    x,
    y,
    z
  );
}
export function torus(p, c, x, y, z, r, t, rx = 0, ry = 0) {
  const m = mesh(p, new T.TorusGeometry(r, t, 8, 38), c, x, y, z);
  m.rotation.set(rx, ry, 0);
  return m;
}
export function line(p, c, path, r = 0.002, closed = false, n = 8) {
  const curve = new T.CatmullRomCurve3(
    path.map((p) => v(...p)),
    closed,
    'centripetal'
  );
  return mesh(p, new T.TubeGeometry(curve, Math.max(path.length * 3, 10), r, n, closed), c);
}
export function indexed(pos, tri, uv) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}
// Each cross section is [y, x radius, z radius, x offset, z offset].
export function loft(p, c, sections, name = '', segments = 46, alter = null, layers = 3) {
  const pos = [],
    uv = [],
    tri = [],
    rows = (sections.length - 1) * layers;
  const get = (j, k) => sections[Math.min(sections.length - 1, Math.max(0, j))][k] ?? 0;
  for (let i = 0; i <= rows; i++) {
    const j = Math.floor(i / layers),
      f = i / layers - j;
    const [h, rx, rz, cx, cz] = [0, 1, 2, 3, 4].map((k) => {
      const a = get(j - 1, k),
        b = get(j, k),
        d = get(j + 1, k),
        e = get(j + 2, k);
      return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * b - a - 3 * d + e)));
    });
    for (let k = 0; k < segments; k++) {
      const u = k / segments,
        theta = u * TAU;
      const x = cx + rx * sin(theta),
        z = cz + rz * cos(theta);
      pos.push(...(alter ? alter(x, h, z, theta, i / rows, cx, cz) : [x, h, z]));
      uv.push(u, i / rows);
      if (i < rows) {
        const a = i * segments + k,
          b = i * segments + ((k + 1) % segments);
        tri.push(a, b, a + segments, b, b + segments, a + segments);
      }
    }
  }
  for (const j of [0, rows * segments])
    for (let k = 1; k < segments - 1; k++) {
      if (j === 0) tri.push(0, k + 1, k);
      else tri.push(j, j + k, j + k + 1);
    }
  return mesh(p, indexed(pos, tri, uv), c, 0, 0, 0, name);
}
export function strip(p, c, nx, ny, surface, name) {
  const pos = [],
    tri = [],
    uv = [];
  for (let i = 0; i <= ny; i++)
    for (let j = 0; j <= nx; j++) {
      const u = j / nx,
        t = i / ny;
      pos.push(...surface(u, t));
      uv.push(u, 1 - t);
      if (i < ny && j < nx) {
        const a = i * (nx + 1) + j;
        tri.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
      }
    }
  const m = paint(c);
  m.side = T.DoubleSide;
  return mesh(p, indexed(pos, tri, uv), m, 0, 0, 0, name);
}
export function textile(w, h, draw) {
  const can = document.createElement('canvas');
  can.width = w;
  can.height = h;
  const ctx = can.getContext('2d');
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(can);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
export function badge(p, x, y, z, w, h, draw) {
  const map = textile(384, Math.round((384 * h) / w), draw);
  const m = mesh(
    p,
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      alphaTest: 0.08,
      side: T.DoubleSide,
      depthWrite: false,
    }),
    x,
    y,
    z
  );
  m.castShadow = false;
  return m;
}
export function mark(p, x, y, z, sz, c = 0xffe8a2) {
  const g = group(p, x, y, z);
  const a = box(g, c, 0, 0, 0, sz * 0.42, sz, 0.002, 0.001);
  a.rotation.z = 0.16;
  box(g, c, 0, 0, 0.001, sz, sz * 0.345, 0.002, 0.001).rotation.z = 0.16;
  return g;
}
