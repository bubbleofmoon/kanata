/**
 * #69 MMD 预演本地标尺与镜头核对核心（不访问 B 站、不处理未授权 MMD 素材）。
 * 在线工具初始 10x、单位换算与三渲二参数在缺少真实 PMX/VMD 输入时仅作假设/本地模拟，并明确标注未测。
 */
export const MMD_ASSUMPTIONS = {
  onlineInitialScale: 10,
  mmdUnitMeters: 0.08,
  unitNote: '常见 MMD 尺度约定为 1 单位≈0.08m；在线工具内部显示单位未实测，需在获得授权 PMX/VMD 后复核',
  onlineToonNote: '在线页面的三渲二具体参数（轮廓深浅、阴影阈值等）未取得，本页仅使用本地 Three.js 近似',
};

export const LOCAL_SHOTS = {
  full: { position: [2.1, 1.35, 3.0], target: [0, 0.86, 0], fov: 32, aspect: 3 / 2 },
  close: { position: [1.05, 1.32, 1.25], target: [0, 1.2, 0], fov: 30, aspect: 3 / 2 },
};

export const LOCAL_TOON = {
  mode: 'local-three-toon-approx',
  steps: 3,
  outline: false,
  note: '近似三渲二阶梯明暗；不是 MMD 在线工具或 MMD 着色器参数',
};

export const MMD_OPERATION_CHECKLIST = [
  { step: 1, action: '确认本地 PMX/PMD 角色、VMD 动作与舞台 GLB 的许可允许在该在线工具及本项目中使用，未获准素材不上传', status: 'blocked-no-authorized-input' },
  { step: 2, action: '打开 MMD 在线动画工作室 V4.1（不下载或分发其页面资源），选择本地角色 PMX/PMD 与 VMD 动作', status: 'not-run-no-network' },
  { step: 3, action: '导入自制或获准的 GLB 舞台，记录界面初始 10 倍缩放与最终显示比例；注意灯光、动画、物理不随舞台导入', status: 'local-simulation-only' },
  { step: 4, action: '用已知 1.000m 刻度尺、1.600m 参考柱、0.160m 台阶和接地点核对舞台缩放与朝向；不用在线舞台判断真实地图尺度或碰撞', status: 'local-ruler-verified-online-untested' },
  { step: 5, action: '设置同一动作时刻的全身与近景机位，记录可见的相机、时间、三渲二参数；工具不显示的参数记作估计或未知', status: 'local-camera-recorded-online-unknown' },
  { step: 6, action: '用同一机位参数在离线 Three.js 复拍并比较构图、遮挡、准备时间；只复用分镜信息，不把录制视频当游戏实时画面', status: 'local-reshoot-verified' },
];

export function scaleConversionTable(dimensionsMeters, unitMeters = MMD_ASSUMPTIONS.mmdUnitMeters, initialScale = MMD_ASSUMPTIONS.onlineInitialScale) {
  const rows = Object.entries(dimensionsMeters)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .map(([name, meters]) => ({
      name,
      glbMeters: meters,
      onlineUnits: Number((meters * initialScale).toFixed(6)),
      onlineAssumedMeters: Number((meters * initialScale * unitMeters).toFixed(6)),
      onlineErrorPercent: Number(((initialScale * unitMeters - 1) * 100).toFixed(2)),
      correctionFactorToGlbScale: Number((1 / (initialScale * unitMeters)).toFixed(6)),
      correctedImportScale: Number((initialScale * (1 / (initialScale * unitMeters))).toFixed(6)),
      correctedMeters: Number((meters * initialScale * (1 / (initialScale * unitMeters)) * unitMeters).toFixed(6)),
    }));
  return {
    assumptions: { ...MMD_ASSUMPTIONS, unitMeters, initialScale },
    formula: 'onlineAssumedMeters = glbMeters * initialScale * unitMeters; correctedImportScale = 1 / unitMeters',
    rows,
  };
}

/** 同一时刻的机位记录（可序列化，复拍时按记录恢复）。 */
export function makeShotRecord(name, shot, time, clip = 'Idle', toon = LOCAL_TOON) {
  return {
    schema: 'kanata.mmd-local-shot/1',
    name,
    clip,
    time,
    camera: {
      position: [...shot.position],
      target: [...shot.target],
      fov: shot.fov,
      aspect: shot.aspect ?? 3 / 2,
    },
    toon: { ...toon },
    onlineUnknown: ['onlineInitialScaleRealUnit', 'onlineCameraUi', 'onlineToonParameters', 'onlinePhysics'],
  };
}

export function projectPoint(point, shot, width, height) {
  const { position, target, fov } = shot;
  const fx = target[0] - position[0],
    fy = target[1] - position[1],
    fz = target[2] - position[2];
  const fl = Math.hypot(fx, fy, fz);
  const forward = [fx / fl, fy / fl, fz / fl];
  // right = forward × up (up = 0,1,0)
  let rx = forward[1] * 0 - forward[2] * 1;
  let ry = forward[2] * 0 - forward[0] * 0;
  let rz = forward[0] * 1 - forward[1] * 0;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  // up = right × forward
  const ux = ry * forward[2] - rz * forward[1];
  const uy = rz * forward[0] - rx * forward[2];
  const uz = rx * forward[1] - ry * forward[0];
  const vx = point[0] - position[0],
    vy = point[1] - position[1],
    vz = point[2] - position[2];
  const cx = vx * rx + vy * ry + vz * rz;
  const cy = vx * ux + vy * uy + vz * uz;
  const cz = vx * forward[0] + vy * forward[1] + vz * forward[2];
  const aspect = shot.aspect ?? width / height;
  const f = 1 / Math.tan((fov * Math.PI) / 360);
  if (cz <= 0.001) return null;
  const ndcX = (cx * f) / (aspect * cz);
  const ndcY = (cy * f) / cz;
  return {
    ndc: [ndcX, ndcY],
    pixel: [((ndcX + 1) / 2) * width, ((1 - ndcY) / 2) * height],
    depth: cz,
  };
}

export function projectBounds(bounds, shot, width, height) {
  const corners = [];
  for (const x of [bounds.minX, bounds.maxX])
    for (const y of [bounds.minY, bounds.maxY])
      for (const z of [bounds.minZ, bounds.maxZ]) corners.push(projectPoint([x, y, z], shot, width, height));
  const valid = corners.filter(Boolean);
  const xs = valid.map((p) => p.pixel[0]);
  const ys = valid.map((p) => p.pixel[1]);
  const box = {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
  return {
    corners: valid,
    box,
    widthPx: box.maxX - box.minX,
    heightPx: box.maxY - box.minY,
    coverageWidth: (box.maxX - box.minX) / width,
    coverageHeight: (box.maxY - box.minY) / height,
    fullyInside: valid.length === 8 && box.minX >= 0 && box.maxX <= width && box.minY >= 0 && box.maxY <= height,
  };
}
