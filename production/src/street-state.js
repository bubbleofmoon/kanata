// 街道漫游状态与纯逻辑：键盘、触屏、地图与测试共用。
import { samplePolyline } from './geo.js';

export const WALK_SPEED = 4.2; // m/s
export const TURN_SPEED = 105; // deg/s
export const PITCH_SPEED = 78; // deg/s
export const MIN_PITCH = -80;
export const MAX_PITCH = 80;

function normBearing(deg) {
  return ((deg % 360) + 360) % 360;
}

export function createStreetState(route, views, cameraCfg) {
  const startView = views.find((v) => v.index === cameraCfg.initialViewIndex) ?? views[0] ?? { m: 0, bearing: cameraCfg.recenterBearing };
  return {
    m: Math.max(0, Math.min(route.length, startView.m ?? 0)),
    bearing: normBearing(startView.bearing ?? cameraCfg.recenterBearing),
    pitch: 0,
    routeLength: route.length,
    viewIndex: startView.index ?? 0,
  };
}

export function resetStreetState(route, views, cameraCfg) {
  return createStreetState(route, views, cameraCfg);
}

export function clampMileage(m, routeLength) {
  if (!Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(routeLength, m));
}

export function applyStreetInput(state, input, dt, routeLength) {
  const step = Math.max(0, Math.min(0.1, dt));
  let m = state.m;
  if (input.forward) m += WALK_SPEED * step;
  if (input.backward) m -= WALK_SPEED * step;
  let bearing = state.bearing;
  if (input.turnLeft) bearing -= TURN_SPEED * step;
  if (input.turnRight) bearing += TURN_SPEED * step;
  let pitch = state.pitch;
  if (input.lookUp) pitch += PITCH_SPEED * step;
  if (input.lookDown) pitch -= PITCH_SPEED * step;
  return {
    ...state,
    m: clampMileage(m, routeLength),
    bearing: normBearing(bearing),
    pitch: Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch)),
  };
}

export function applyLookDelta(state, dxPixels, dyPixels, sensitivity = 0.16) {
  return {
    ...state,
    bearing: normBearing(state.bearing + dxPixels * sensitivity),
    pitch: Math.max(MIN_PITCH, Math.min(MAX_PITCH, state.pitch - dyPixels * sensitivity)),
  };
}

export function recenterState(state, cameraCfg) {
  return {
    ...state,
    bearing: normBearing(cameraCfg.recenterBearing),
    pitch: cameraCfg.recenterPitch ?? 0,
  };
}

export function jumpToViewState(state, views, index) {
  const view = views.find((v) => v.index === index);
  if (!view) return { ...state };
  return {
    ...state,
    m: Math.max(0, Math.min(state.routeLength, view.m)),
    bearing: normBearing(view.bearing),
    pitch: 0,
    viewIndex: view.index,
  };
}

export function nearestViewIndex(views, m) {
  let best = views[0]?.index ?? 0;
  let bestD = Infinity;
  for (const v of views) {
    const d = Math.abs(v.m - m);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = v.index;
    }
  }
  return best;
}

/** 给定里程和状态，返回相机世界位姿。 */
export function cameraPoseFor(state, route, cameraCfg) {
  const p = samplePolyline(route.nodes, state.m);
  const profile = route.profile;
  let groundY = null;
  if (profile.length) {
    if (state.m <= profile[0].m) groundY = profile[0].y;
    else if (state.m >= profile[profile.length - 1].m) groundY = profile[profile.length - 1].y;
    else {
      let lo = 0;
      let hi = profile.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (profile[mid].m <= state.m) lo = mid;
        else hi = mid;
      }
      const a = profile[lo];
      const b = profile[hi];
      const t = b.m > a.m ? (state.m - a.m) / (b.m - a.m) : 0;
      groundY = a.y + (b.y - a.y) * t;
    }
  }
  return {
    x: p.x,
    y: (groundY ?? 0) + cameraCfg.eyeHeight,
    z: p.z,
    groundY,
    bearing: state.bearing,
    pitch: state.pitch,
    fov: cameraCfg.fov,
  };
}
