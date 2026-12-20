import * as T from 'three';
import { PI, sin, cos, rng } from '../../sakura/src/mesh.js';
import { type, dot, label } from '../../sakura/src/graphics.js';
import { vending, bike, pot } from '../../sakura/src/props.js';
import { center, grade, tangent, ground, railZ, highwayZ } from './geo.js';

const iron = 0x43464c,
  silver = 0x989994,
  ivory = 0xe8e1c9,
  cable = 0x2a3242,
  orange = 0xe99931;
const poles = [
  [-1, -111],
  [-1, -95.32],
  [-1, -74.54],
  [-1, -57.41],
  [-1, -39.31],
  [-1, -22.54],
  [-1, -8.89],
  [1, -108.438],
  [1, -87.27],
  [1, -71.617],
  [1, -49.943],
  [1, -30.57],
  [1, -13.233],
];

function poleLabel(b, n) {
  const art = b.art.draw('pole' + n, 98, 148, (g, w, h) => {
    g.fillStyle = '#f6eddc';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#35527a';
    g.fillRect(0, 0, w, 57);
    type(g, '鎌倉', w / 2, 31, 30, '#fcf2da');
    type(g, '日坂', 49, 80, 29, '#283745');
    type(g, String(n), 49, 122, 36, '#283745');
  });
  b.face(0, 1.816, 0.169, 0.157, 0.253, art);
}
function pole(b, x, z, id, west) {
  const y = grade(z) + 0.022,
    sgn = west ? 1 : -1,
    transformer = [2, 4, 8, 11].includes(id);
  b.at(x, y, z, 0, () => {
    b.cyl(0, 4.803, 0, 0.166, 9.652, 0x938f85, 12, null, 0.731, 5);
    b.cyl(0, 0.387, 0, 0.177, 0.767, 0x73736c, 10);
    if (id % 3 !== 1)
      for (let j = 0; j < 7; j++) b.cyl(0, 0.182 + 0.171 * j, 0, 0.181, 0.172, j % 2 ? 0x333339 : 0xeab353, 12);
    for (const yy of [1.364, 2.119, 3.068, 5.194, 6.634, 8.163, 9.084])
      b.cyl(0, yy, 0, 0.183, 0.073, 0x51545a, 10);
    for (let i = 0; i < 12; i++)
      b.box((i % 2 === 0 ? -1 : 1) * 0.157, 2.159 + i * 0.512, 0, 0.251, 0.041, 0.048, iron);
    b.at(0, 0, 0, sgn * PI * 0.47, () => poleLabel(b, id + 18));
    b.cyl(0.102, 4.416, 0.148, 0.021, 6.428, 0x484748, 5);
    for (const h of [5.371, 8.389, 9.219]) {
      const v = h < 6 ? 0.672 : 1.012;
      b.box(0, h, 0.015, 2 * v + 0.18, 0.094, 0.12, iron);
      for (const side of [-1, 1]) {
        b.rod([0, h - 0.536, 0], [v * 0.757 * side, h, 0], 0.027, iron);
        b.cyl(v * side, h + 0.115, 0.021, 0.037, 0.258, iron, 7);
        for (let j = 0; j < 3; j++) b.cyl(v * side, h + 0.114 + j * 0.064, 0.021, 0.076, 0.047, 0xcbcabf, 8);
      }
    }
    if (transformer) {
      for (let j = 0; j < 2; j++) {
        const a = (0.443 + j * 0.572) * sgn;
        b.cyl(a, 7.582, 0.016, 0.239, 0.847, 0x848985, 12);
        for (let k = 0; k < 3; k++) b.cyl(a, 7.204 + k * 0.403, 0.016, 0.251, 0.052, 0x515c60, 12);
        b.pipe(
          [
            [a, 7.981, 0.044],
            [a + 0.046, 8.071, 0.217],
            [a * 0.7, 8.533, 0.11],
            [a * 0.7, 8.613, 0],
          ],
          0.022,
          cable
        );
      }
      b.box(0.695 * sgn, 7.06, 0, 1.12, 0.136, 0.432, iron);
      b.box(-0.365 * sgn, 5.92, 0, 0.426, 0.687, 0.367, 0x697474);
      b.ring(-0.187 * sgn, 4.799, 0.023, 0.31, 0.024, cable, [0, PI / 2, 0]);
      b.wire([0.146, 6.394, 0], [0.562 * sgn, 6.01, 0.053], 0.462, 0.021, cable, 12);
    }
    if (west && id !== 6) {
      b.pipe(
        [
          [0, 3.972, 0],
          [0.352, 4.436, 0],
          [1.276, 4.584, 0],
        ],
        0.034,
        silver
      );
      b.box(1.38, 4.561, 0, 0.698, 0.114, 0.27, 0x7e827e);
      b.ball(1.386, 4.496, 0, 0.264, 0.052, 0.116, 0xf9f1e2, 9);
    }
    b.shade(0, 0.019, 0, 0.687, 0.61, 0.516);
  });
}
function lines(b) {
  const r = rng(2831),
    all = poles.map(([s, z], j) => {
      const x = center(z) + s * (j === 6 ? 4.715 : j === 12 ? 5.096 : 3.956);
      pole(b, x, z, j, s < 0);
      return [x, grade(z), z];
    });
  for (let i = 1; i < all.length; i++) {
    if (i === 7) continue;
    const [x, y, z] = all[i - 1],
      [u, v, w] = all[i];
    const west = i < 7;
    for (const [h, d, rad] of [
      [9.486, -1.012, 0.014],
      [9.486, 1.012, 0.013],
      [8.657, -1.012, 0.012],
      [8.657, 1.012, 0.014],
      [5.677, -0.651, 0.019],
      [5.568, 0.651, 0.022],
      [5.361, 0.45, 0.016],
      [5.269, 0.263, 0.013],
    ]) {
      if (!west && h < 8 && i < 12) continue;
      b.wire([x + d, y + h, z], [u + d, v + h, w], r(0.167, 0.594), rad, cable);
    }
    if (i % 3 !== 0) {
      const dir = west ? -1 : 1;
      for (let j = 0; j < 2; j++)
        b.wire(
          [u, v + 6.618 + j * 0.111, w],
          [u + dir * 12, v + 7.551 + j * 0.147, w + 6.16],
          0.982,
          0.012,
          cable
        );
    }
  }
  for (const [a, d] of [
    [2, 9],
    [4, 10],
    [6, 12],
  ]) {
    const [x, y, z] = all[a],
      [xx, yy, zz] = all[d];
    for (let i = 0; i < 3; i++) {
      const h = a === 6 ? 8.117 : 6.184;
      b.wire(
        [x, y + h + i * 0.108, z],
        [xx, yy + h + i * 0.146, zz],
        0.531 + i * 0.181,
        i === 0 ? 0.02 : 0.012,
        cable,
        16
      );
    }
  }
  const a = all[6];
  b.wire([a[0], a[1] + 5.441, a[2]], [-10.842, 15.921, railZ(-10.842) - 2.57], 0.17, 0.018, cable);
  for (let j = 0; j < 3; j++)
    b.wire(
      [a[0], a[1] + 5.12 + j * 0.094, a[2]],
      [10.686, 16.341 + j * 0.081, -4.781],
      0.364 + j * 0.146,
      0.016,
      cable
    );
  b.flush('street utility lines');
}
function signs(b) {
  const x = center(-10.295) + 3.563;
  b.at(x, grade(-10.295), -10.295, PI - 0.22, () => {
    b.cyl(0, 1.826, 0, 0.049, 3.683, silver, 10);
    b.cyl(0, 3.251, 0.093, 0.447, 0.063, 0xa4a9a9, 32, [PI / 2, 0, 0]);
    const art = b.art.draw('no parking', 184, 184, (g) => {
      dot(g, 92, 92, 92, '#f6f5de');
      dot(g, 92, 92, 90, '#d34840');
      dot(g, 92, 92, 73, '#22588b');
      g.save();
      g.translate(92, 92);
      g.rotate(-0.702);
      g.fillStyle = '#d94641';
      g.fillRect(-7, -79, 14, 158);
      g.restore();
    });
    b.face(0, 3.251, 0.133, 0.893, 0.893, art);
    b.box(-0.278, 2.897, -0.078, 0.591, 0.043, 0.054, iron);
    b.box(-0.545, 2.88, -0.065, 0.603, 0.586, 0.079, ivory);
    const sign = b.art.draw('walk', 166, 166, (g) => {
      g.fillStyle = '#29639e';
      g.fillRect(0, 0, 166, 166);
      g.fillStyle = '#fcf5df';
      g.beginPath();
      g.moveTo(83, 6);
      g.lineTo(7, 149);
      g.lineTo(159, 149);
      g.fill();
      g.strokeStyle = '#274d81';
      g.lineWidth = 9;
      g.lineCap = 'round';
      dot(g, 83, 53, 11, '#25496c');
      g.beginPath();
      g.moveTo(86, 69);
      g.lineTo(78, 95);
      g.lineTo(60, 116);
      g.moveTo(78, 95);
      g.lineTo(104, 116);
      g.moveTo(65, 87);
      g.lineTo(84, 73);
      g.lineTo(98, 91);
      g.stroke();
      for (let i = 0; i < 5; i++) {
        g.fillStyle = '#285075';
        g.fillRect(38 + i * 18, 126, 9, 15);
      }
    });
    b.face(-0.545, 2.88, -0.019, 0.595, 0.577, sign);
  });
  const side = center(-47.9) + 3.87;
  b.at(side, grade(-47.9), -47.9, PI - 0.102, () => {
    b.cyl(0, 1.88, 0, 0.05, 3.79, 0xa7a7a1, 8);
    b.box(-0.455, 3.354, 0, 2.16, 0.671, 0.126, silver);
    label(
      b,
      -0.455,
      3.354,
      0.068,
      2.085,
      0.614,
      '七 里 ガ 浜　←',
      '#fffdf0',
      '#255d91',
      'S H I C H I R I G A H A M A'
    );
    b.box(0, 2.739, 0, 0.616, 0.509, 0.087, ivory);
    label(b, 0, 2.741, 0.052, 0.598, 0.481, '日 坂', '#384854', '#fdf6d9', 'HIZAKA');
  });
  const warning = b.art.draw('warning sign', 174, 174, (g) => {
    g.fillStyle = '#eaa435';
    g.fillRect(0, 0, 174, 174);
    g.strokeStyle = '#292d33';
    g.lineWidth = 6;
    g.strokeRect(6, 6, 162, 162);
    g.save();
    g.translate(87, 87);
    g.rotate(PI / 4);
    g.fillStyle = '#25292a';
    g.fillRect(-37, -48, 74, 81);
    g.fillRect(-27, 31, 12, 15);
    g.fillRect(14, 31, 12, 15);
    g.fillStyle = '#f7ac34';
    g.fillRect(-29, -34, 58, 33);
    dot(g, -19, 17, 8, '#ffac45');
    dot(g, 19, 17, 8, '#ffac45');
    g.strokeStyle = '#323439';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-54, 62);
    g.lineTo(54, 62);
    g.stroke();
    g.restore();
  });
  b.at(center(-31.32) - 3.897, grade(-31.32), -31.32, PI + 0.115, () => {
    b.cyl(0, 1.411, 0, 0.045, 2.838, silver);
    b.box(0, 2.713, 0, 0.741, 0.741, 0.072, silver, [0, 0, PI / 4]);
    b.plane(0, 2.713, 0.041, 0.724, 0.724, 0xffffff, [0, 0, PI / 4], warning);
    label(b, 0, 2.031, 0.064, 0.751, 0.239, 'この先　踏切', '#263743', '#fffde3');
  });
  b.flush('street signs');
}
function corners(b) {
  const z = -55,
    x = center(z) - 3.875;
  b.at(x, grade(z) + 0.022, z, PI / 2 + tangent(z), () => {
    vending(b, 0, 0, 0, 0, 0xc93f3e);
    b.box(-0.817, 0.393, 0.014, 0.472, 0.824, 0.487, 0xe6e4d7);
    b.box(-0.817, 0.81, 0.014, 0.487, 0.082, 0.492, 0x465864);
    for (const s of [-1, 1]) b.cyl(-0.817 + s * 0.104, 0.865, 0.01, 0.074, 0.033, 0x303c44, 10);
    label(b, -0.817, 0.661, 0.264, 0.358, 0.141, '空き缶', '#45686b', '#efefe3');
    pot(b, 0.853, 0.011, 0.016, 0.185, 0xffb0c7, 118, 0xb78054);
  });
  b.at(
    center(-63.47) - 3.857,
    grade(-63.47) + 0.039,
    -63.47,
    PI / 2 + tangent(-63.47),
    () => {
      bike(b, 0, 0, 0, -0.072, 0x9b482d);
    },
    0,
    0.113
  );
  b.at(center(-28.236) - 4.191, grade(-28.236), -28.236, PI / 2 + tangent(-28.236), () => {
    b.box(0, 1.12, 0, 0.83, 0.632, 0.047, 0x2f5755);
    label(b, 0, 1.121, 0.032, 0.771, 0.558, '腰 越', '#ffeac8', '#1e625f', '鎌倉市   KOSHIGOE');
  });
  // Low fence and trimmed hedge by the west footpath.
  for (let j = 0; j < 10; j++) {
    const x = -5.279 - j * 1.347,
      z = -8.224 - j * 0.212,
      y = ground(x, z);
    b.box(x, y + 0.284, z, 1.348, 0.59, 0.256, 0x999383, [0, -0.109, 0]);
    b.box(x, y + 0.595, z, 1.391, 0.086, 0.331, 0xbbb8a8, [0, -0.109, 0]);
  }
  b.flush('neighborhood details');
}

export function roadside(b) {
  lines(b);
  signs(b);
  corners(b);
}

export function mirror(b, scene, renderer, u) {
  const x = -3.67,
    z = -6.418,
    y = ground(x, z) + 0.089,
    turn = PI - 0.916;
  b.at(x, y, z, turn, () => {
    b.cyl(0, 1.25, 0, 0.046, 2.5, 0xfb8924, 10);
    b.cyl(0, 0.471, 0, 0.081, 0.911, iron, 8);
    b.cyl(0, 2.961, 0.098, 0.528, 0.135, orange, 40, [PI / 2, 0, 0]);
    b.cyl(0, 2.961, 0.152, 0.494, 0.041, 0x79523f, 40, [PI / 2, 0, 0]);
    b.box(0, 1.896, 0.05, 0.268, 0.722, 0.035, 0xebe6d1);
    b.face(
      0,
      1.892,
      0.074,
      0.242,
      0.663,
      b.art.draw('convex caution', 102, 281, (g, w, h) => {
        g.fillStyle = '#fff4dd';
        g.fillRect(0, 0, w, h);
        type(g, '注', 51, 91, 77, '#cd4934');
        type(g, '意', 51, 191, 77, '#cd4934');
      })
    );
  });
  b.flush('convex mirror');
  const cap = new T.WebGLRenderTarget(384, 384);
  const camera = new T.PerspectiveCamera(112, 1, 0.081, 5200);
  camera.position.set(x + 0.291, y + 2.966, z - 0.294);
  camera.lookAt(-1.59, 15.3, -31);
  const material = new T.ShaderMaterial({
    uniforms: { pic: { value: cap.texture }, white: u.white },
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;uniform sampler2D pic;uniform float white;
   void main(){vec2 q=(st-.5)*2.;float k=length(q);
    vec3 c=texture2D(pic,vec2(.5)+vec2(-q.x,q.y)*(.286+.203*k*k)).rgb;
    c=mix(c,vec3(.81,.88,.971),.113+.341*pow(k,5.));
    gl_FragColor=vec4(mix(c,vec3(.77,.823,.836),white),1.);}`,
  });
  const disc = new T.Mesh(new T.CircleGeometry(0.476, 44), material);
  disc.position.set(x + 0.196 * sin(turn), y + 2.961, z + 0.196 * cos(turn));
  disc.rotation.y = turn;
  disc.userData.dynamic = true;
  scene.add(disc);
  let prev = -1;
  return () => {
    if (prev === u.spring.value) return;
    prev = u.spring.value;
    disc.visible = false;
    const white = u.white.value;
    u.white.value = 0;
    renderer.setRenderTarget(cap);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    u.white.value = white;
    disc.visible = true;
  };
}

function compactCar(b, color) {
  const dark = 0x293644;
  b.box(0, 0.63, 0, 3.737, 0.657, 1.642, color);
  b.box(0, 1.181, 0, 2.712, 0.516, 1.491, dark);
  b.box(0, 1.474, 0, 2.598, 0.153, 1.548, color);
  for (const s of [-1, 1]) {
    for (const xx of [-1.194, 1.194]) {
      b.cyl(xx, 0.315, s * 0.79, 0.314, 0.185, 0x2c3039, 12, [PI / 2, 0, 0]);
      b.cyl(xx, 0.315, s * 0.894, 0.174, 0.034, 0xacaeb1, 12, [PI / 2, 0, 0]);
    }
    b.glass(0, 1.19, s * 0.755, 2.657, 0.424);
    for (const x of [-1.321, 0, 1.331]) b.box(x, 1.19, s * 0.754, 0.1, 0.563, 0.098, color);
    b.box(0.512, 0.855, s * 0.843, 0.141, 0.039, 0.042, dark);
    b.box(1.273, 1.101, s * 0.906, 0.199, 0.131, 0.172, color);
    b.box(1.893, 0.721, s * 0.586, 0.078, 0.204, 0.347, ivory);
    b.box(-1.888, 0.647, s * 0.623, 0.084, 0.357, 0.189, 0xce3830);
  }
  b.box(0, 0.316, 0, 3.512, 0.166, 1.387, iron);
  b.box(1.916, 0.639, 0, 0.046, 0.238, 0.729, iron);
  b.shade(0, 0.032, 0, 5.196, 2.809, 0.721);
}
export function traffic(b, scene) {
  const cars = [0xf6eddb, 0x4c8596, 0xdeac57].map((c) => {
    const o = new T.Group();
    o.userData.dynamic = true;
    scene.add(o);
    compactCar(b, c);
    b.flush('coastal traffic', o);
    return o;
  });
  return (t) =>
    cars.forEach((o, i) => {
      const sign = i === 1 ? -1 : 1;
      const x = (((t * (i === 1 ? 8.9 : 9.3) + [3, 95, 187][i]) % 300) - 150) * sign;
      const z = highwayZ(x) - sign * 1.891;
      o.position.set(x, ground(x, z) + 0.071, z);
      o.rotation.y = -Math.atan((highwayZ(x + 1) - highwayZ(x - 1)) * 0.5) + (sign === 1 ? 0 : PI);
    });
}
