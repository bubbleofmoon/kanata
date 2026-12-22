// 原创绘制「内陆弯路」Tiled 对象层平面图的作者脚本。
// 本脚本只在人工准备输入时使用，生成静态 JSON；正式生成流程只读取 JSON。
// 所有几何均为本项目原创，不含任何其他项目素材。
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outRoot = resolve(here, '..');

const PX_PER_M = 10;
const ORIGIN_PX = { x: 700, y: 750 };
const MAP_W = 1400;
const MAP_H = 1300;
const ELEV_A = { x: -52, z: -50, h: 22.4 };
const ELEV_B = { x: -52, z: 26, h: 16.8 };

function elevation(x, z) {
  const dx = ELEV_B.x - ELEV_A.x;
  const dz = ELEV_B.z - ELEV_A.z;
  const len2 = dx * dx + dz * dz;
  const t = ((x - ELEV_A.x) * dx + (z - ELEV_A.z) * dz) / len2;
  return ELEV_A.h + (ELEV_B.h - ELEV_A.h) * t;
}
const toPx = ([x, z]) => [ORIGIN_PX.x + x * PX_PER_M, ORIGIN_PX.y + z * PX_PER_M];
const round = (v) => Math.round(v * 1e6) / 1e6;

let nextId = 1;
function props(list) {
  return Object.entries(list).map(([name, value]) => ({
    name,
    type: typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float') : typeof value === 'boolean' ? 'bool' : 'string',
    value,
  }));
}
function shapeObject({ name, type, local, closed, properties }) {
  const world = local.map(toPx);
  const xs = world.map((p) => p[0]);
  const ys = world.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const points = world.map(([x, y]) => ({ x: round(x - minX), y: round(y - minY) }));
  return {
    id: nextId++,
    name,
    type,
    x: round(minX),
    y: round(minY),
    width: round(maxX - minX),
    height: round(maxY - minY),
    rotation: 0,
    visible: true,
    properties: props(properties || {}),
    ...(closed ? { polygon: points } : { polyline: points }),
  };
}
function pointObject({ name, type, local, properties }) {
  const [x, y] = toPx(local);
  return {
    id: nextId++,
    name,
    type,
    x: round(x),
    y: round(y),
    width: 0,
    height: 0,
    rotation: 0,
    point: true,
    visible: true,
    properties: props(properties || {}),
  };
}

const mainRoad = [
  [-52, -50],
  [-34, -46],
  [-14, -40],
  [10, -34],
  [30, -26],
  [42, -14],
  [40, 0],
  [30, -8],
  [12, -12],
  [0, 0],
  [-20, 12],
  [-40, 18],
  [-52, 26],
];
const branchNorth = [
  [10, -34],
  [18, -46],
  [24, -60],
];
const walkMain = mainRoad.map((p) => [...p]);
const buildings = [
  {
    name: 'bldg-inland-entry',
    local: [
      [-50, -43],
      [-40, -43],
      [-40, -40],
      [-43, -40],
      [-43, -37],
      [-40, -37],
      [-40, -35],
      [-49.2, -35],
      [-49.2, -36],
      [-50, -36],
    ],
    height: 7.5,
  },
  {
    name: 'bldg-inland-concave',
    local: [
      [-8, -30],
      [4, -30],
      [4, -27.5],
      [0, -27.5],
      [0, -25],
      [4, -25],
      [4, -23],
      [-8, -23],
    ],
    height: 8.6,
  },
  {
    name: 'bldg-inland-boundary-block',
    local: [
      [23, -4],
      [32, -4],
      [32, 4],
      [23, 4],
    ],
    height: 9.2,
  },
  {
    name: 'bldg-inland-hairpin',
    local: [
      [22, -20],
      [28, -20],
      [28, -13],
      [22, -13],
    ],
    height: 6.8,
  },
  {
    name: 'bldg-inland-south',
    local: [
      [-34, 4],
      [-24, 4],
      [-24, 10],
      [-34, 10],
    ],
    height: 6.2,
  },
  {
    name: 'bldg-inland-small',
    local: [
      [-14, 12],
      [-8, 12],
      [-8, 18],
      [-14, 18],
    ],
    height: 4.6,
  },
];

const terrainExtent = [
  [-65, -70],
  [65, -70],
  [65, 50],
  [-65, 50],
];

// 路线沿折线按里程插值，视点锚点放在路线上。
function routeLength(points) {
  let s = 0;
  for (let i = 1; i < points.length; i++)
    s += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return s;
}
function atMileage(points, m) {
  let left = m;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= L || i === points.length - 1) {
      const t = Math.max(0, Math.min(1, left / L));
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t };
    }
    left -= L;
  }
  return { x: points.at(-1)[0], z: points.at(-1)[1] };
}

const total = routeLength(mainRoad);
const viewSpecs = [
  { name: 'view-start', m: 0, label: '入口高侧' },
  { name: 'view-branch', m: 24, label: '支路口前' },
  { name: 'view-hairpin', m: Math.round(total * 0.62 * 10) / 10, label: '回弯外侧' },
  { name: 'view-end', m: Math.round(total * 10) / 10, label: '终点低侧' },
];
const views = viewSpecs.map((v) => {
  const p = atMileage(mainRoad, v.m);
  const p2 = atMileage(mainRoad, Math.min(total, v.m + 1.5));
  const p0 = atMileage(mainRoad, Math.max(0, v.m - 1.5));
  const dx = p2.x - p0.x;
  const dz = p2.z - p0.z;
  // 朝向沿路线切线，按指北为 0°、顺时针为正换算。
  const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  return { ...v, ...p, bearing: Math.round(bearing * 100) / 100 };
});

const map = {
  compressionlevel: -1,
  height: MAP_H,
  width: MAP_W,
  infinite: false,
  orientation: 'orthogonal',
  renderorder: 'right-down',
  tiledversion: '1.10.2',
  type: 'map',
  version: '1.10',
  tileheight: 10,
  tilewidth: 10,
  properties: props({
    mapKind: 'fictional',
    title: '内陆弯路',
    author: 'KANATA B-line original authoring (project license)',
    source: 'generation/input/authoring/draw-drawn-map.mjs',
    license: 'PolyForm Noncommercial License 1.0.0 (project original)',
    axis: 'X east, Y up, Z south',
    pixelsPerMetre: PX_PER_M,
    pixelOrigin: `${ORIGIN_PX.x},${ORIGIN_PX.y}`,
    elevationModel: 'plane',
    elevationRefA: `${ELEV_A.x},${ELEV_A.z}`,
    elevA_Metres: ELEV_A.h,
    elevationRefB: `${ELEV_B.x},${ELEV_B.z}`,
    elevB_Metres: ELEV_B.h,
    terrainStepMetres: 2,
    terrainExtentLocal: '-65,-70,65,50',
    routeConnectionToleranceMetres: 0.05,
  }),
  layers: [
    {
      id: 1,
      name: 'terrain',
      type: 'objectgroup',
      draworder: 'topobject',
      visible: true,
      opacity: 1,
      objects: [
        shapeObject({
          name: 'terrain-extent',
          type: 'terrain',
          local: terrainExtent,
          closed: true,
          properties: { role: 'terrain-extent' },
        }),
      ],
    },
    {
      id: 2,
      name: 'roads',
      type: 'objectgroup',
      draworder: 'topobject',
      visible: true,
      opacity: 1,
      objects: [
        shapeObject({
          name: 'road-main',
          type: 'road',
          local: mainRoad,
          closed: false,
          properties: { kind: 'residential', knownLengthMetres: round(total) },
        }),
        shapeObject({
          name: 'road-branch-north',
          type: 'road',
          local: branchNorth,
          closed: false,
          properties: { kind: 'service', connectsTo: 'road-main' },
        }),
      ],
    },
    {
      id: 3,
      name: 'walk',
      type: 'objectgroup',
      draworder: 'topobject',
      visible: true,
      opacity: 1,
      objects: [
        shapeObject({
          name: 'walk-main',
          type: 'walk',
          local: walkMain,
          closed: false,
          properties: { routeId: 'walk-main', widthMetres: 3.6 },
        }),
      ],
    },
    {
      id: 4,
      name: 'buildings',
      type: 'objectgroup',
      draworder: 'topobject',
      visible: true,
      opacity: 1,
      objects: buildings.map((b) => {
        const cx = b.local.reduce((s, p) => s + p[0], 0) / b.local.length;
        const cz = b.local.reduce((s, p) => s + p[1], 0) / b.local.length;
        const base = Math.round((elevation(cx, cz) + 0.05) * 100) / 100;
        return shapeObject({
          name: b.name,
          type: 'building',
          local: b.local,
          closed: true,
          properties: {
            sourceId: b.name,
            heightMetres: b.height,
            baseMetres: base,
            baseSource: 'author from plane elevation at footprint centroid',
          },
        });
      }),
    },
    {
      id: 5,
      name: 'views',
      type: 'objectgroup',
      draworder: 'topobject',
      visible: true,
      opacity: 1,
      objects: viewSpecs.map((v, i) => {
        const view = views[i];
        return pointObject({
          name: v.name,
          type: 'view',
          local: [view.x, view.z],
          properties: {
            routeId: 'walk-main',
            atMetres: v.m,
            bearingDeg: view.bearing,
            label: v.label,
          },
        });
      }),
    },
  ],
};

function pointSegDist(p, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}
function minDistPolyToPoly(polyA, polyB) {
  let best = Infinity;
  for (let i = 0; i < polyA.length; i++) {
    const a0 = polyA[i];
    const a1 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b0 = polyB[j];
      const b1 = polyB[(j + 1) % polyB.length];
      for (const p of [a0, a1]) best = Math.min(best, pointSegDist(p, b0, b1));
      for (const p of [b0, b1]) best = Math.min(best, pointSegDist(p, a0, a1));
    }
  }
  return best;
}

const diagnostics = {
  routeLengthMetres: round(total),
  houseCount: buildings.length,
  views: views.map((v) => ({ name: v.name, atMetres: v.m, bearingDeg: v.bearing, x: round(v.x), z: round(v.z) })),
  elevations: { A: ELEV_A, B: ELEV_B },
  branchStart: branchNorth[0],
  hairpinSameZCheck: (() => {
    // 找两条互不相邻线段在同一 Z 上给出不同 X 的例子。
    const segs = mainRoad.slice(1).map((p, i) => [mainRoad[i], p]);
    for (let z = -40; z <= 20; z += 0.5) {
      const xs = [];
      for (const [a, b] of segs) {
        if ((a[1] - z) * (b[1] - z) <= 0 && a[1] !== b[1]) {
          const t = (z - a[1]) / (b[1] - a[1]);
          if (t >= 0 && t <= 1) xs.push(a[0] + (b[0] - a[0]) * t);
        }
      }
      if (xs.length >= 2 && Math.max(...xs) - Math.min(...xs) > 1) {
        return { z, xs: xs.map((x) => round(x)) };
      }
    }
    return null;
  })(),
  buildingRoadClearance: buildings.map((b) => ({
    id: b.name,
    minDistanceToMainMetres: round(
      Math.min(...mainRoad.slice(1).map((p, i) => minDistPolyToPoly(b.local, [mainRoad[i], p])))
    ),
    minDistanceToBranchMetres: round(
      Math.min(...branchNorth.slice(1).map((p, i) => minDistPolyToPoly(b.local, [branchNorth[i], p])))
    ),
  })),
};

mkdirSync(outRoot, { recursive: true });
writeFileSync(resolve(outRoot, 'drawn-map.json'), JSON.stringify(map, null, 2) + '\n');
writeFileSync(resolve(outRoot, 'drawn-map.notes.json'), JSON.stringify({
  schema: 'kanata.drawn-map-notes/1',
  title: '内陆弯路 · 作者登记与假设',
  mapFile: 'input/drawn-map.json',
  coordinateSystem: { origin: 'Tiled 像素原点 (700,750)', axes: 'X 东、Y 上、Z 南', units: '米（pixelsPerMetre=10）' },
  authoring: {
    method: '原创脚本绘制对象层，静态 JSON 作为正式输入；未从其他项目或手调样片复制任何几何或摆位。',
    script: 'generation/input/authoring/draw-drawn-map.mjs',
    note: '脚本运行耗时属于代理执行，不代表人工绘制工时；人工整理工时未测。',
  },
  registered: diagnostics,
  assumptions: [
    '唯一比例：10 像素/米；局部原点为地图像素 (700,750)。',
    '地面为平面坡：由 A(-52,-50)=22.4m 与 B(-52,26)=16.8m 两点确定，其余位置按平面插值计算。',
    '建筑仅给轮廓、高度与底高；用途、树种、海岸和铁路均未提供，未知。',
    '支路名义连接主路对象 road-main 的对象 3 号顶点附近；由连接容差 0.05 米按几何判断。',
    '视点里程是作者登记值，坐标放在路线对应里程处。',
  ],
  license: 'PolyForm Noncommercial License 1.0.0（项目原创）',
}, null, 2) + '\n');
console.log(JSON.stringify(diagnostics, null, 2));
