// 小地图投影与点选：与街景使用同一路线数据，结果稳定可解释。
import { projectPointToPolyline, polygonCentroid } from './geo.js';

export function createMapTransform(route, bounds, width, height, padding = 18) {
  const b = bounds ?? route.bounds;
  const minX = b.minX ?? -110;
  const maxX = b.maxX ?? 110;
  const minZ = b.minZ ?? -192;
  const maxZ = b.maxZ ?? 64;
  const spanX = Math.max(1e-6, maxX - minX);
  const spanZ = Math.max(1e-6, maxZ - minZ);
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanZ);
  const originX = (width - spanX * scale) / 2;
  const originY = (height - spanZ * scale) / 2;
  return {
    width,
    height,
    bounds: { minX, maxX, minZ, maxZ },
    scale,
    originX,
    originY,
    localToCanvas(x, z) {
      // 北向上：X 向东为屏幕右，Z 向南为屏幕下。
      return { x: originX + (x - minX) * scale, y: originY + (z - minZ) * scale };
    },
    canvasToLocal(cx, cy) {
      return {
        x: minX + (cx - originX) / scale,
        z: minZ + (cy - originY) / scale,
      };
    },
  };
}

export function pickRouteMileage(route, localX, localZ) {
  const hit = projectPointToPolyline(route.nodes, localX, localZ);
  return {
    m: Math.max(0, Math.min(route.length, hit.m)),
    distanceMetres: hit.distance,
    projectedX: hit.x,
    projectedZ: hit.z,
    segment: hit.segment,
    t: hit.t,
    tieBreak: 'nearest-distance-then-smaller-mileage',
  };
}

export function computeMapBounds(route, buildings, terrainBounds) {
  const xs = [];
  const zs = [];
  for (const n of route.nodes) {
    xs.push(n.x);
    zs.push(n.z);
  }
  if (buildings) {
    for (const b of buildings) {
      const c = polygonCentroid(b.footprint.map(([x, z]) => ({ x, z })));
      xs.push(c.x);
      zs.push(c.z);
    }
  }
  if (terrainBounds) {
    xs.push(terrainBounds.minX * 0.35, terrainBounds.maxX * 0.35);
    zs.push(terrainBounds.minZ * 0.35, terrainBounds.maxZ * 0.35);
  }
  const minX = Math.min(...xs) - 12;
  const maxX = Math.max(...xs) + 12;
  const minZ = Math.min(...zs) - 12;
  const maxZ = Math.max(...zs) + 12;
  return { minX, maxX, minZ, maxZ };
}
