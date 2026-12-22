import * as T from 'three';
const { min, max, exp, sqrt } = Math;

// Positions are local to the garment attachment. Pinning, stretch, shear and
// bend constraints use that same coordinate system, including while posing.
export class Drape {
  constructor({ nx = 16, ny = 23, surface, material, anchor, wind = 0.34, collide, name }) {
    this.nx = nx;
    this.ny = ny;
    this.wind = wind;
    this.collide = collide;
    const count = (nx + 1) * (ny + 1),
      positions = new Float32Array(count * 3),
      uv = new Float32Array(count * 2);
    this.weights = new Float32Array(count);
    const indices = [],
      lin = [],
      bend = [];
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const i = x + (nx + 1) * y,
          u = x / nx,
          v = y / ny;
        positions.set(surface(u, v), 3 * i);
        uv.set([u, 1 - v], 2 * i);
        this.weights[i] = anchor ? anchor(u, v) : y === 0 ? 0 : 1;
        if (x < nx && y < ny) indices.push(i, i + nx + 1, i + 1, i + 1, i + nx + 1, i + nx + 2);
      }
    const edge = (i, j, stiff = 0.98, bag = lin) => {
      const a = i * 3,
        b = j * 3;
      const rest = Math.hypot(
        positions[a] - positions[b],
        positions[a + 1] - positions[b + 1],
        positions[a + 2] - positions[b + 2]
      );
      bag.push(a, b, rest, stiff);
    };
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const i = x + (nx + 1) * y;
        if (x < nx) edge(i, i + 1);
        if (y < ny) edge(i, i + nx + 1);
        if (x < nx && y < ny) {
          edge(i, i + nx + 2, 0.72);
          edge(i + 1, i + nx + 1, 0.72);
        }
        if (x + 2 <= nx) edge(i, i + 2, 0.38, bend);
        if (y + 2 <= ny) edge(i, i + 2 * (nx + 1), 0.44, bend);
      }
    this.edges = new Float32Array([...lin, ...bend]);
    const geometry = new T.BufferGeometry();
    geometry.setIndex(indices);
    this.attr = new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', this.attr);
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    this.p = positions;
    this.prev = positions.slice();
    this.rest = positions.slice();
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData.drape = this;
    this.hold = null;
    this.remainder = 0;
  }
  reset() {
    this.p.set(this.rest);
    this.prev.set(this.rest);
    this.remainder = 0;
    this.hold = null;
    this.refresh();
  }
  refresh() {
    this.attr.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
  }
  start(hit) {
    const point = this.mesh.worldToLocal(hit.point.clone());
    let closest = Infinity,
      i = -1;
    for (const j of [hit.face.a, hit.face.b, hit.face.c]) {
      if (this.weights[j] < 0.1) continue;
      const diff = new T.Vector3().fromArray(this.p, j * 3).distanceToSquared(point);
      if (diff < closest) {
        closest = diff;
        i = j;
      }
    }
    if (i < 0) return false;
    this.hold = {
      i: i * 3,
      target: point.clone(),
      delta: new T.Vector3().fromArray(this.p, i * 3).sub(point),
    };
    return true;
  }
  drag(world) {
    if (!this.hold) return;
    const h = this.hold,
      rest = new T.Vector3().fromArray(this.rest, h.i);
    h.target.copy(this.mesh.worldToLocal(world.clone())).add(h.delta);
    h.target.sub(rest).clampLength(0, 0.54).add(rest);
  }
  release() {
    this.hold = null;
  }
  solve(dt, t, air) {
    const { p, prev, rest, weights, hold, edges } = this;
    const damping = exp(-dt * 5.4);
    for (let i = 0; i < p.length; i += 3) {
      const w = weights[i / 3];
      if (!w) continue;
      const ripple =
        this.wind *
        air *
        (Math.sin(t * 2.5 + rest[i + 1] * 4 + rest[i] * 6) + 0.38 * Math.sin(t * 5.2 + rest[i + 1] * 8));
      for (let k = 0; k < 3; k++) {
        const j = i + k,
          cur = p[j];
        const v = (cur - prev[j]) * damping;
        const accel = k === 0 ? 0.58 * ripple : k === 1 ? -1.75 : 0.76 * ripple + 0.23;
        const returnForce = (rest[j] - cur) * (hold ? 20 : 47);
        prev[j] = cur;
        p[j] = cur + v + dt * dt * (accel + returnForce) * w;
      }
    }
    for (let iter = 0; iter < 7; iter++) {
      const sign = iter % 2 === 0 ? 1 : -1;
      for (let e = sign === 1 ? 0 : edges.length - 4; e >= 0 && e < edges.length; e += sign * 4) {
        const a = edges[e],
          b = edges[e + 1];
        const wa = weights[a / 3],
          wb = weights[b / 3];
        if (wa + wb === 0) continue;
        const x = p[b] - p[a],
          y = p[b + 1] - p[a + 1],
          z = p[b + 2] - p[a + 2];
        const l = sqrt(x * x + y * y + z * z);
        if (l < 1e-7) continue;
        const c = ((1 - edges[e + 2] / l) * edges[e + 3]) / (wa + wb);
        p[a] += wa * c * x;
        p[a + 1] += wa * c * y;
        p[a + 2] += wa * c * z;
        p[b] -= wb * c * x;
        p[b + 1] -= wb * c * y;
        p[b + 2] -= wb * c * z;
      }
      if (hold) {
        const { i, target } = hold;
        p[i] += (target.x - p[i]) * 0.67;
        p[i + 1] += (target.y - p[i + 1]) * 0.67;
        p[i + 2] += (target.z - p[i + 2]) * 0.67;
      }
      if (this.collide)
        for (let i = 0; i < p.length; i += 3) if (weights[i / 3] !== 0) this.collide(p, i, rest);
    }
    for (let j = 0; j < p.length; j++) prev[j] = max(p[j] - 0.025, min(p[j] + 0.025, prev[j]));
  }
  update(delta, clock, air = 1) {
    const h = 1 / 90;
    this.remainder += min(0.045, delta);
    if (this.remainder < h) return;
    while (this.remainder >= h) {
      this.solve(h, clock - this.remainder, air);
      this.remainder -= h;
    }
    this.refresh();
  }
}

// A localized spring deformation in the mesh's original space. For skinned
// meshes the ray hit is localized on the currently posed triangle, then mapped
// back to the bind coordinates using the triangle's barycentric weights.
export class Stretch {
  constructor(hit, radius = 0.125) {
    const o = hit.object,
      attr = o.geometry.getAttribute('position');
    const { a, b, c } = hit.face;
    const posed = [a, b, c].map((i) => o.getVertexPosition(i, new T.Vector3()).applyMatrix4(o.matrixWorld));
    const tri = new T.Triangle(...posed),
      uvw = new T.Vector3();
    tri.getBarycoord(hit.point, uvw);
    this.original = o.geometry;
    const base = [a, b, c].map((i) => new T.Vector3().fromBufferAttribute(attr, i));
    const center = base[0]
      .clone()
      .multiplyScalar(uvw.x)
      .addScaledVector(base[1], uvw.y)
      .addScaledVector(base[2], uvw.z);
    const m = o.matrixWorld.clone();
    if (o.isSkinnedMesh) {
      const boneMix = new T.Matrix4();
      boneMix.elements.fill(0);
      const joints = o.geometry.getAttribute('skinIndex'),
        weights = o.geometry.getAttribute('skinWeight');
      for (const [index, k] of [
        [a, uvw.x],
        [b, uvw.y],
        [c, uvw.z],
      ]) {
        for (let j = 0; j < 4; j++) {
          const bone = joints.getComponent(index, j),
            w = k * weights.getComponent(index, j);
          if (!w) continue;
          const bm = new T.Matrix4().multiplyMatrices(
            o.skeleton.bones[bone].matrixWorld,
            o.skeleton.boneInverses[bone]
          );
          for (let s = 0; s < 16; s++) boneMix.elements[s] += bm.elements[s] * w;
        }
      }
      m.multiply(o.bindMatrixInverse).multiply(boneMix).multiply(o.bindMatrix);
    }
    this.inverse = new T.Matrix3().setFromMatrix4(m).invert();
    this.hit = hit.point.clone();
    const maxEdge = Math.max(
      posed[0].distanceTo(posed[1]),
      posed[1].distanceTo(posed[2]),
      posed[0].distanceTo(posed[2])
    );
    const reach = max(radius, min(0.42, maxEdge * 0.96));
    const p = new T.Vector3(),
      linear = new T.Matrix3().setFromMatrix4(m);
    this.vertices = [];
    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i);
      const { x, y, z } = p;
      const d = p.sub(center).applyMatrix3(linear).length() / reach;
      if (d < 1) {
        const lock = o.userData.preserveTop ? max(0, min(1, (y + 0.789) / 0.078, (-0.171 - y) / 0.124)) : 1;
        const falloff = (1 - d * d) ** 3 * lock;
        this.vertices.push({ i, x, y, z, w: falloff });
      }
    }
    if (this.vertices.length === 0) return;
    const clone = this.original.clone();
    this.attr = clone.getAttribute('position');
    this.object = o;
    o.geometry = clone;
    this.offset = new T.Vector3();
    this.target = new T.Vector3();
    this.speed = new T.Vector3();
    this.released = false;
    this.local = new T.Vector3();
    this.maxPull = Math.min(0.22, reach * 1.24);
  }
  drag(world) {
    if (this.object) this.target.copy(world).sub(this.hit).clampLength(0, this.maxPull);
  }
  release() {
    this.released = true;
    if (this.target) this.target.set(0, 0, 0);
  }
  update(dt) {
    if (!this.object) return false;
    const steps = Math.max(1, Math.ceil(dt * 120)),
      h = Math.min(0.045, dt) / steps;
    for (let j = 0; j < steps; j++) {
      this.speed
        .addScaledVector(this.target, 480 * h)
        .addScaledVector(this.offset, -480 * h)
        .multiplyScalar(exp(-16 * h));
      this.offset.addScaledVector(this.speed, h);
    }
    this.local.copy(this.offset).applyMatrix3(this.inverse);
    const { x, y, z } = this.local;
    for (const v of this.vertices) this.attr.setXYZ(v.i, v.x + x * v.w, v.y + y * v.w, v.z + z * v.w);
    this.attr.needsUpdate = true;
    if (this.attr.count < 65000) this.object.geometry.computeVertexNormals();
    if (this.released && this.offset.length() < 0.00025 && this.speed.length() < 0.002) {
      this.restore();
      return false;
    }
    return true;
  }
  restore() {
    if (!this.object) return;
    const copy = this.object.geometry;
    this.object.geometry = this.original;
    copy.dispose();
    this.object = null;
  }
}
