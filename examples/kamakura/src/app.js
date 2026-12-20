import { earth } from './earth.js';
import { petals } from './breeze.js';
import { interfaceFor } from './ui.js';
import { frame, duration } from './tour.js';
import { Seaside, soundtrack } from './sound.js';
import { plant } from './leaves.js';
import { roadside, traffic, mirror } from './roadside.js';
import { service } from './motion.js';
import { rollingStock } from './enoden.js';
import { railway } from './crossing.js';
import { walls } from './walls.js';
import * as T from 'three';
import { Atlas, Painter, PI } from '../../sakura/src/mesh.js';
import { finishing } from '../../sakura/src/finish.js';
import { engine } from './paint.js';
import { land } from './land.js';
import { architecture } from './houses.js';
import { sea } from './sea.js';
import { route, length, clamp, mix, smooth, nodes } from './geo.js';

const el = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search),
  fixed = qs.has('still'),
  rad = PI / 180;
const canvas = el('view'),
  atlas = new Atlas();
let low = qs.has('low') || (matchMedia('(pointer:coarse)').matches && !qs.has('high'));
const { renderer, scene, camera, staticWorld, u, materials, bake } = engine(canvas, atlas, low);
// Preserve the visible cable radius. Tag long spans for sub-texel coverage
// in the baked shadow map (see the DEPTH_PASS in paint.js).
class StreetPainter extends Painter {
  rod(a, b, r, c, sides, end, mode) {
    const wire = r <= 0.023 && Math.min(a[1], b[1]) > 14.9 && Math.hypot(b[0] - a[0], b[2] - a[2]) > 0.38;
    super.rod(a, b, r, c, sides, end, wire ? 12 : mode);
  }
}
const b = new StreetPainter(atlas, materials, staticWorld);
land(b);
architecture(b);
walls(b);
plant(b);
const seaTime = sea(b, scene, u);
roadside(b);
const refresh = mirror(b, scene, renderer, u),
  vehicles = traffic(b, scene);
const gates = railway(b, scene),
  train = rollingStock(b, scene);
const falling = petals(scene, u),
  audio = new Seaside();
const render = finishing(renderer, scene, camera);
renderer.info.autoReset = false;
bake();
const param = (key, fallback) => {
  const v = Number(qs.get(key) ?? fallback);
  return Number.isFinite(v) ? v : fallback;
};
let m = clamp(param('m', 58), 0, length),
  bearing = 175,
  pitch = -0.09,
  time = param('t', 10.42),
  zoom = 1,
  paused = fixed,
  flight = 0;
u.spring.value = +qs.has('spring');
u.white.value = +qs.has('white');
function size() {
  const factor = Math.min(
    devicePixelRatio,
    low ? 1.25 : 2,
    Math.sqrt((low ? 1010000 : 2600000) / (innerWidth * innerHeight))
  );
  renderer.setPixelRatio(factor);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
}
function draw() {
  const p = route(m);
  camera.position.set(mix(p.x, -23, flight), mix(p.y + 1.64, 114, flight), mix(p.z, -122, flight));
  camera.rotation.set(mix(pitch, -0.928, flight), PI - mix(bearing - 180, -15, flight) * rad, 0, 'YXZ');
  camera.fov = mix((camera.aspect < 1 ? 78 : 56) / zoom, camera.aspect < 1 ? 69 : 55, flight);
  camera.updateProjectionMatrix();
  u.tick.value = time;
  seaTime(time);
  const state = service(time);
  train(state);
  gates(state);
  u.trainX.value = state.x;
  vehicles(time);
  falling(low);
  refresh();
  renderer.info.reset();
  render(low);
}
size();
window.addEventListener('resize', size);
let mode = qs.has('earth') ? 'earth' : 'street',
  tour = -1,
  flightTime = 0;
let planet;
function tourFrame(seconds) {
  const f = frame(seconds);
  m = f.m;
  bearing = f.bearing;
  pitch = f.pitch;
  time = f.time;
  zoom = f.zoom;
  flight = f.flight;
  u.spring.value = f.spring;
}
function takeControl() {
  if (tour >= 0) {
    tour = -1;
    flight = 0;
  }
}
function face() {
  bearing = 175;
  pitch = -0.09;
  zoom = 1;
}
function guide() {
  if (tour >= 0) {
    takeControl();
    return;
  }
  tour = 0;
  paused = false;
  tourFrame(0);
}
function home() {
  takeControl();
  mode = 'earth';
  planet ??= earth(renderer);
  planet.focus();
  el('veil').style.opacity = 0;
  flight = 0;
  audio.update(time, route(m), true);
}
function enter() {
  if (mode !== 'earth') return;
  mode = 'flight';
  m = 0;
  time = 0;
  flightTime = 0;
  paused = false;
  face();
}
const app = {
  audio,
  get globe() {
    return planet;
  },
  get m() {
    return m;
  },
  get zoom() {
    return zoom;
  },
  get bearing() {
    return bearing;
  },
  get altitude() {
    return route(m).y;
  },
  get mode() {
    return mode;
  },
  get spring() {
    return !!u.spring.value;
  },
  get white() {
    return !!u.white.value;
  },
  get paused() {
    return paused;
  },
  get low() {
    return low;
  },
  get flying() {
    return mode === 'flight';
  },
  get onEarth() {
    return mode === 'earth';
  },
  get touring() {
    return tour >= 0;
  },
  takeControl,
  face,
  home,
  enter,
  guide,
  set(v) {
    m = clamp(v, 0, length);
  },
  turn(dx, dy) {
    bearing = (bearing + dx + 360) % 360;
    pitch = clamp(pitch + dy, -1.33, 1.27);
  },
  focus(scale) {
    zoom = clamp(zoom * scale, 0.78, 1.83);
  },
  style() {
    u.white.value = 1 - u.white.value;
  },
  train() {
    time = 5.54;
    bearing = 181;
    pitch = -0.048;
    zoom = 1.083;
    paused = false;
  },
  season() {
    u.spring.value = 1 - u.spring.value;
  },
  pause() {
    paused = !paused;
  },
  quality() {
    low = !low;
    size();
  },
};
const ui = interfaceFor(app);
const reduce = matchMedia('(prefers-reduced-motion:reduce)');
function display(dt) {
  if (mode === 'earth') {
    planet.draw();
    ui.sync();
    return;
  }
  if (mode === 'flight') {
    flightTime += dt;
    const a = reduce.matches ? 1 : clamp(flightTime / 3.73);
    el('veil').style.opacity = clamp(1.128 - Math.abs(a - 0.422) * 9);
    if (a < 0.422) {
      planet.draw(a / 0.422);
      ui.sync();
      return;
    }
    flight = 1 - smooth(a, 0.422, 1);
    if (a >= 1) {
      mode = 'street';
      flight = 0;
      canvas.focus();
    }
  } else {
    ui.input(dt);
    if (!paused && !ui.blocked()) {
      if (tour >= 0) {
        tour += dt;
        tourFrame(Math.min(tour, duration));
        if (tour >= duration) takeControl();
      } else time += dt;
    }
  }
  audio.update(time, route(m), paused || ui.blocked() || mode !== 'street');
  draw();
  ui.sync();
}
let prev = performance.now();
function run(now) {
  const dt = clamp((now - prev) * 0.001, 0, 0.1);
  prev = now;
  display(dt);
  requestAnimationFrame(run);
}
if (qs.has('clean')) ui.clean(true);
if (mode === 'earth') home();
if (qs.has('tour')) guide();
if (qs.has('test'))
  window.demo = {
    snapshot() {
      const meshes = staticWorld.children.filter((obj) => obj.name.endsWith('/paint'));
      const cars = scene.children
        .flatMap((item) => item.children)
        .filter((o) => o.name.startsWith('Enoden') && o.userData.layer === 'paint');
      const carBounds = cars.map((o) => {
        o.geometry.computeBoundingBox();
        const box = o.geometry.boundingBox;
        return { name: o.name, min: box.min.toArray(), max: box.max.toArray() };
      });
      const terrain = meshes.filter((s) => s.name.startsWith('terrain/'));
      const streets = meshes.filter((s) => s.name.startsWith('Hizaka/'));
      const houses = meshes.filter((s) => s.name.startsWith('PLATEAU '));
      const roads = meshes.filter((s) => s.name.startsWith('way '));
      const ray = new T.Raycaster(),
        v = new T.Vector3(0, -1, 0);
      const surface = (x, z, objects) => {
        ray.set(new T.Vector3(x, 65, z), v);
        return ray.intersectObjects(objects, false)[0]?.point.y;
      };
      const checks = Array.from({ length: 187 }, (_, i) => {
        const p = route(Math.min(i * 0.5, length));
        return { ...p, terrain: surface(p.x, p.z, terrain), street: surface(p.x, p.z, streets) };
      });
      return {
        samples: checks,
        carBounds,
        ways: roads.map((s) => s.name),
        houses: houses.map((s) => s.name),
        heights: houses.map((s) => {
          s.geometry.computeBoundingBox();
          return s.geometry.boundingBox.max.y;
        }),
        junctions: nodes.map((p) => ({ ...p, street: surface(p.x, p.z, streets) })),
      };
    },

    pose(
      pos = 58,
      t = time,
      az = 175,
      el = -0.09,
      up = 0,
      season = u.spring.value,
      white = u.white.value,
      mag = 1
    ) {
      mode = 'street';
      tour = -1;
      m = clamp(pos, 0, length);
      time = t;
      bearing = az;
      pitch = el;
      flight = up;
      zoom = mag;
      u.spring.value = season;
      u.white.value = white;
      draw();
      ui.sync();
    },
    tourFrame(t) {
      tourFrame(t);
      draw();
    },
    jpeg(t) {
      tourFrame(t);
      draw();
      return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
    },
    soundtrack,
    info() {
      return {
        m,
        bearing,
        pitch,
        flight,
        time,
        zoom,
        tour,
        mode,
        paused,
        low,
        spring: app.spring,
        white: app.white,
        eye: camera.position.toArray(),
        nodes,
        atlas: atlas.y + atlas.row,
        tri: renderer.info.render.triangles,
        calls: renderer.info.render.calls,
      };
    },
  };
display(0);
document.body.classList.add('ready');
if (!fixed) requestAnimationFrame(run);
if (!fixed && !qs.has('clean') && mode === 'street' && !qs.has('tour'))
  ui.flash(
    matchMedia('(pointer:coarse)').matches
      ? '按住箭头移动 · 拖动环视 · 点地图选位置'
      : 'W / S 前后走　拖动环视　G 自动导览'
  );
