// 道口与电车时间线：纯函数，浏览器与 Node 测试共用同一模拟。

export function trainTotalLength(cfg) {
  return cfg.carCount * cfg.carLength + cfg.carGap * (cfg.carCount - 1);
}

export function timelineSummary(cfg, crossingS) {
  const totalLength = trainTotalLength(cfg);
  const tailClear = cfg.trainEnter + totalLength / cfg.speedMetresPerSecond;
  const events = [
    { t: cfg.warningStart, event: 'warning-start', label: '预警灯开始闪烁' },
    { t: cfg.gateLowerStart, event: 'gate-lower-start', label: '栏杆开始落下' },
    { t: cfg.gateLowerEnd, event: 'gate-down', label: '栏杆落到位' },
    { t: cfg.trainEnter, event: 'train-enter', label: '车头进入道口' },
    { t: tailClear, event: 'train-clear', label: '车尾清空道口' },
    { t: cfg.gateRaiseStart, event: 'gate-raise-start', label: '栏杆开始抬起' },
    { t: cfg.gateRaiseEnd, event: 'gate-up', label: '栏杆复位' },
  ].sort((a, b) => a.t - b.t);
  return {
    periodSeconds: cfg.periodSeconds,
    totalLengthMetres: totalLength,
    crossingS,
    tailClearSeconds: tailClear,
    events,
    checks: {
      warningBeforeGateLower: cfg.warningStart < cfg.gateLowerStart,
      gateDownBeforeTrainEnter: cfg.gateLowerEnd < cfg.trainEnter,
      trainClearBeforeGateRaise: tailClear < cfg.gateRaiseStart,
      gateUpAfterTailClear: cfg.gateRaiseEnd > tailClear,
    },
  };
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

export function crossingStateAt(timeSeconds, cfg, crossingS) {
  const period = cfg.periodSeconds;
  const t = ((timeSeconds % period) + period) % period;
  const totalLength = trainTotalLength(cfg);
  const tailClear = cfg.trainEnter + totalLength / cfg.speedMetresPerSecond;
  const warningActive = t >= cfg.warningStart && t <= cfg.gateRaiseEnd;
  const blinkPhase = Math.floor(t * 2) % 2;
  let downAmount = 0;
  let gateState = 'up';
  if (t >= cfg.gateLowerStart && t < cfg.gateLowerEnd) {
    downAmount = smoothstep((t - cfg.gateLowerStart) / (cfg.gateLowerEnd - cfg.gateLowerStart));
    gateState = 'lowering';
  } else if (t >= cfg.gateLowerEnd && t < cfg.gateRaiseStart) {
    downAmount = 1;
    gateState = 'down';
  } else if (t >= cfg.gateRaiseStart && t < cfg.gateRaiseEnd) {
    downAmount = 1 - smoothstep((t - cfg.gateRaiseStart) / (cfg.gateRaiseEnd - cfg.gateRaiseStart));
    gateState = 'raising';
  }
  const frontS = crossingS + (t - cfg.trainEnter) * cfg.speedMetresPerSecond;
  const rearS = frontS - totalLength;
  const occupied = frontS >= crossingS - 1e-9 && rearS <= crossingS + 1e-9;
  const showStart = 1.0;
  const showEnd = 24.0;
  const trainVisible = t >= showStart && t <= showEnd;
  return {
    time: timeSeconds,
    cycleTime: t,
    period,
    frontS,
    rearS,
    totalLength,
    tailClear,
    trainVisible,
    occupied,
    warning: { active: warningActive, blinkPhase, left: warningActive && blinkPhase === 0, right: warningActive && blinkPhase === 1 },
    gate: { state: gateState, downAmount, closed: gateState === 'down' },
    events: {
      warningActive,
      gateLowering: gateState === 'lowering',
      gateDown: gateState === 'down',
      trainOccupies: occupied,
      gateRaising: gateState === 'raising',
    },
  };
}

export function sampleRail(rail, s) {
  const pts = rail.points;
  if (!pts.length) return null;
  if (s <= pts[0].s) {
    return { x: pts[0].x, y: pts[0].y, z: pts[0].z, s: pts[0].s, bearing: railBearing(pts, 0) };
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (s <= b.s || i === pts.length - 2) {
      const len = b.s - a.s;
      const t = len > 1e-12 ? clamp01((s - a.s) / len) : 0;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        s,
        bearing: railBearing(pts, i),
      };
    }
  }
  return null;
}

export function railBearing(pts, i) {
  const a = pts[i];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/** 返回两节车厢的轮组与车体中心位置，供渲染和轮轨误差核对。 */
export function trainPlacementAt(timeSeconds, cfg, rail) {
  const st = crossingStateAt(timeSeconds, cfg, rail.crossing.s);
  const cars = [];
  const { carCount, carLength, carGap, bogieOffset, wheelRadius } = {
    ...cfg,
    bogieOffset: rail.bogieOffset ?? cfg.carLength * 0.32,
    wheelRadius: cfg.wheelRadius ?? 0.43,
  };
  for (let i = 0; i < carCount; i++) {
    const centerS = st.frontS - carLength / 2 - i * (carLength + carGap);
    const frontBogieS = centerS + bogieOffset;
    const rearBogieS = centerS - bogieOffset;
    const center = sampleRail(rail, centerS);
    const frontBogie = sampleRail(rail, frontBogieS);
    const rearBogie = sampleRail(rail, rearBogieS);
    cars.push({
      index: i,
      centerS,
      center,
      frontBogie,
      rearBogie,
      wheelContactResidualMetres: Math.max(
        Math.abs(frontBogie.y - center.y),
        Math.abs(rearBogie.y - center.y),
      ),
      wheelRadius,
    });
  }
  return { crossing: st, cars };
}
