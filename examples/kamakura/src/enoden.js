import * as T from 'three';
import { PI } from '../../sakura/src/mesh.js';
import { label } from '../../sakura/src/graphics.js';
import { passenger } from '../../sakura/src/neighbors.js';
import { carriagePose } from './motion.js';
import { railZ, trackBed } from './geo.js';

const pine = 0x105945,
  green = 0x116649,
  trim = 0xf6e6b5,
  cream = 0xffefc9;
const iron = 0x39424a,
  black = 0x1f2c34,
  steel = 0x88938e;
function cab(b) {
  b.at(0, 0, 6.24, 0, () => {
    b.box(0, 1.36, 0, 2.266, 1.012, 0.221, pine);
    b.box(0, 2.302, 0, 2.263, 1.122, 0.196, cream);
    b.box(0, 2.862, -0.038, 2.142, 0.229, 0.187, trim);
    b.box(0, 1.827, 0.117, 2.334, 0.061, 0.072, 0xe5cfa4);
    b.box(0, 0.911, 0.11, 2.28, 0.057, 0.037, 0xa4b6a3);
    for (const s of [-1, 1]) {
      b.cyl(1.108 * s, 1.347, -0.021, 0.137, 1.012, green, 16);
      b.cyl(1.108 * s, 2.351, -0.021, 0.135, 1.031, cream, 16);
      b.box(0.739 * s, 2.317, 0.122, 0.626, 0.879, 0.047, black);
      b.box(0.739 * s, 2.326, 0.149, 0.558, 0.794, 0.029, 0x385261);
      b.glass(0.739 * s, 2.326, 0.178, 0.57, 0.78);
      b.box(0.739 * s, 2.59, 0.195, 0.562, 0.023, 0.019, iron);
      b.rod([0.532 * s, 1.982, 0.205], [0.779 * s, 2.256, 0.221], 0.014, black);
      b.rod([0.648 * s, 2.119, 0.219], [0.962 * s, 2.431, 0.226], 0.012, black);
      b.cyl(s * 0.984, 1.097, 0.164, 0.105, 0.113, black, 16, [PI / 2, 0, 0]);
      b.cyl(s * 0.984, 1.097, 0.224, 0.072, 0.021, 0xe04537, 12, [PI / 2, 0, 0], 1, 7);
      b.rod([s * 1.063, 1.741, 0.179], [s * 1.063, 1.364, 0.179], 0.016, 0xb1b3a8);
      b.rod([s * 0.784, 0.899, 0], [s * 0.634, 0.536, 0.027], 0.069, iron);
    }
    b.box(0, 1.831, 0.162, 0.718, 1.876, 0.11, 0x194f42);
    b.box(0, 2.29, 0.217, 0.669, 0.965, 0.071, cream);
    b.box(0, 2.313, 0.27, 0.55, 0.773, 0.051, 0x324e57);
    b.glass(0, 2.313, 0.304, 0.521, 0.745);
    b.box(0, 1.383, 0.231, 0.616, 0.762, 0.042, green);
    b.box(0, 1.521, 0.282, 0.496, 0.347, 0.077, iron);

    label(b, -0.661, 1.511, 0.133, 0.358, 0.199, '305', '#fff6ca', '', '', true);
    b.cyl(0, 2.99, 0.12, 0.171, 0.192, iron, 24, [PI / 2, 0, 0]);
    b.cyl(0, 2.99, 0.231, 0.127, 0.051, 0xffefaa, 20, [PI / 2, 0, 0], 1, 7);
    b.cyl(0, 2.99, 0.264, 0.081, 0.037, 0xfffdec, 18, [PI / 2, 0, 0], 1, 7);
    b.box(0, 0.686, 0.037, 1.795, 0.324, 0.213, iron);
    b.box(0, 0.726, 0.224, 0.457, 0.257, 0.251, black);
    for (let i = -4; i <= 4; i++) b.box(i * 0.234, 0.512, 0.079, 0.174, 0.064, 0.232, steel);
  });
}
function doors(b, x) {
  b.box(x, 1.313, 1.154, 1.323, 0.838, 0.092, green);
  b.box(x, 2.773, 1.154, 1.322, 0.261, 0.091, cream);
  for (const s of [-1, 1]) {
    const u = x + s * 0.322;
    b.box(u, 1.857, 1.205, 0.634, 0.223, 0.06, cream);
    b.box(u, 1.734, 1.201, 0.637, 0.119, 0.041, green);
    b.glass(u, 2.297, 1.2, 0.531, 0.726);
    for (const dx of [-0.281, 0.281]) b.box(u + dx, 2.293, 1.198, 0.063, 0.867, 0.044, trim);
    b.box(u, 2.658, 1.203, 0.562, 0.075, 0.046, trim);
    b.box(x + s * 0.025, 1.878, 1.247, 0.024, 1.986, 0.025, black);
    b.box(u, 2.084, 1.207, 0.164, 0.085, 0.007, 0xf4af50);
    b.box(x + s * 0.666, 1.889, 1.239, 0.056, 2.04, 0.08, iron);
    b.box(x + s * 0.721, 1.923, 1.232, 0.056, 1.962, 0.066, cream);
  }
  b.box(x, 0.919, 1.226, 1.369, 0.074, 0.135, steel);
}
function body(b, idx) {
  b.box(0, 0.87, 0, 12.486, 0.151, 2.466, black);
  b.box(0, 0.96, 0, 12.264, 0.045, 2.24, 0x977a5a);
  b.box(0, 0.602, 0, 4.719, 0.42, 1.75, iron);
  b.box(0, 3.016, 0, 12.391, 0.279, 2.322, 0xa8b4ae);
  b.box(0, 3.193, 0, 12.222, 0.113, 1.894, 0x818c89);
  b.box(-6.108, 1.85, 0, 0.175, 2.004, 2.356, green);
  for (const s of [-1, 1]) {
    b.cyl(0, 2.939, s * 1.074, 0.182, 12.49, 0xa4b1a6, 12, [0, 0, PI / 2]);
    b.at(0, 0, 0, s > 0 ? 0 : PI, () => {
      b.box(0, 2.816, 1.176, 12.47, 0.231, 0.144, cream);
      b.box(0, 2.934, 1.196, 12.476, 0.046, 0.122, pine);
      b.box(0, 2.897, 0.617, 11.728, 0.045, 0.137, 0xfff8ce, null, 7);
      for (const x of [-3.682, 3.682]) doors(b, x);
      for (const [x, w, num] of [
        [-5.333, 1.856, 2],
        [0, 5.862, 6],
        [5.333, 1.856, 2],
      ]) {
        b.box(x, 1.342, 1.173, w, 0.863, 0.153, green);
        b.box(x, 1.737, 1.244, w, 0.07, 0.038, trim);
        b.box(x, 0.975, 1.242, w, 0.026, 0.025, 0xb8c7ad);
        b.box(x, 1.804, 1.173, w, 0.106, 0.151, cream);
        b.box(x, 1.231, 0.932, w - 0.132, 0.138, 0.578, 0x9f6750);
        b.box(x, 1.477, 1.09, w - 0.167, 0.476, 0.125, 0x884e40, [0.124, 0, 0]);
        for (let j = 0; j < num; j++) {
          const xx = x + w * ((j + 0.5) / num - 0.5);
          b.glass(xx, 2.282, 1.178, w / num - 0.054, 0.889);
          b.box(xx, 2.337, 1.192, w / num, 0.032, 0.061, 0x514c41);
          for (const k of [-1, 1]) {
            b.box(xx + k * (w / (2 * num) - 0.027), 2.279, 1.184, 0.069, 0.987, 0.168, cream);
            b.box(xx, 2.281 + k * 0.437, 1.201, w / num, 0.055, 0.107, cream);
          }
        }
      }
      b.rod([-5.958, 2.689, 0.662], [5.958, 2.689, 0.662], 0.022, steel);
      for (let k = -11; k <= 11; k++) {
        const x = k * 0.472;
        b.rod([x, 2.7, 0.661], [x, 2.471, 0.66], 0.014, 0xf7ebc8);
        b.ring(x, 2.432, 0.658, 0.071, 0.013, cream, null, 10);
      }
      label(b, -2.428, 1.466, 1.254, 0.49, 0.208, idx ? '355' : '305', '#fff6d0', '', '', true);
      label(b, 0, 1.402, 1.257, 1.031, 0.144, '江 ノ 電', '#f8ecc8', '', '', true);
      b.box(2.298, 1.47, 1.27, 0.696, 0.297, 0.064, 0x33453f);
    });
    for (const axle of [-4.461, 4.461]) {
      b.box(axle, 0.59, s * 0.732, 2.174, 0.267, 0.534, black);
      for (const d of [-0.671, 0.671]) {
        b.cyl(axle + d, 0.482, 0.535 * s, 0.305, 0.123, 0x23262b, 16, [PI / 2, 0, 0]);
        b.cyl(axle + d, 0.498, 1 * s, 0.146, 0.119, 0x505563, 10, [PI / 2, 0, 0]);
      }
      for (let i = 0; i < 5; i++) b.box(axle, 0.389 + i * 0.076, 1.034 * s, 0.414, 0.039, 0.088, steel);
    }
  }
  for (const x of [-4.446, -0.385, 3.913]) {
    b.box(x, 3.356, 0, 1.92, 0.217, 1.56, 0xabb2ac);
    for (let k = 0; k < 10; k++) b.box(x - 0.783 + k * 0.174, 3.483, 0, 0.044, 0.047, 1.087, iron);
  }
  if (idx === 0)
    for (const s of [-1, 1]) {
      b.pipe(
        [
          [-2.416, 3.27, 0.38 * s],
          [-1.395, 4.103, 0.431 * s],
          [-2.411, 4.962, 0.521 * s],
        ],
        0.037,
        iron
      );
      b.rod([-2.46, 4.987, -0.894], [-2.46, 4.987, 0.893], 0.025, black);
    }
  for (const [seat, id] of [
    [-4.98, 1],
    [-1.777, 2],
    [1.75, 0],
    [0.61, 1],
  ])
    passenger(b, seat, 0.939, -0.941, 0, id, true, true);
  b.shade(0, 0.208, 0, 16.69, 3.584, 0.73);
  b.at(0, 0, 0, PI / 2, () => cab(b));
}
export function rollingStock(b, scene) {
  const cars = [],
    destinations = [];
  for (let i = 0; i < 2; i++) {
    const car = new T.Group();
    car.userData.dynamic = true;
    scene.add(car);
    cars.push(car);
    b.at(0, 0, 0, i ? PI : 0, () => body(b, i));
    b.flush('Enoden ' + i, car);
    for (const direction of [1, -1]) {
      const labelGroup = new T.Group();
      const to = direction === 1 ? '鎌 倉' : '藤 沢',
        name = direction === 1 ? 'KAMAKURA' : 'FUJISAWA';
      b.at(0, 0, 0, i ? PI : 0, () => {
        b.at(0, 0, 0, PI / 2, () =>
          label(b, 0, 1.521, 6.568, 0.456, 0.305, to, '#27383e', '#fff6d5', name, true, false, 10)
        );
        for (const side of [0, PI])
          b.at(0, 0, 0, side, () =>
            label(b, 2.298, 1.471, 1.309, 0.629, 0.233, to, '#344842', '#fff8dd', name)
          );
      });
      b.flush('destination', labelGroup);
      car.add(labelGroup);
      destinations.push({ labelGroup, direction });
    }
  }
  const connector = new T.Group();
  connector.userData.dynamic = true;
  scene.add(connector);
  b.box(0, 1.886, 0, 1.238, 2.191, 1.881, iron);
  for (let n = -3; n <= 3; n++) b.box(n * 0.156, 1.86, 0, 0.089, 2.296, 2.11, 0x343b3e);
  b.flush('coupler', connector);
  return ({ x, direction }) => {
    for (const d of destinations) d.labelGroup.visible = direction === d.direction;
    for (let i = 0; i < 2; i++) {
      const station = x + (i === 0 ? 6.55 : -6.55) / Math.hypot(1, (railZ(x + 5) - railZ(x - 5)) * 0.1);
      const pose = carriagePose(station);
      cars[i].position.set(pose.x, trackBed, pose.z);
      cars[i].rotation.y = pose.yaw;
    }
    const p = carriagePose(x);
    connector.position.set(p.x, trackBed, p.z);
    connector.rotation.y = p.yaw;
  };
}
