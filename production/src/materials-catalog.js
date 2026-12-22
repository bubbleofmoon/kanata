// 材质目录：白模与夏日共用同一套几何槽位，只切换材质表现。
// 所有材质均由本项目规则或程序生成，不包含外部非自制贴图。
// 夏日配色偏向清透的日系夏日动画：浅暖直射光配冷蓝环境补光，避免暗部压成纯黑。

export const MATERIAL_CATALOG = Object.freeze({
  // 建筑主体与屋顶
  summerWallCream: {
    category: 'building-wall', source: 'procedural-rule', label: '灰白住宅外壁',
    white: { color: '#e4e1da' },
    summer: { color: '#f4ead7', roughness: 0.93, vertexColors: true },
  },
  summerWallWarm: {
    category: 'building-wall', source: 'procedural-rule', label: '暖米色外壁',
    white: { color: '#e3e0d8' },
    summer: { color: '#f0d6b1', roughness: 0.92, vertexColors: true },
  },
  summerWallSage: {
    category: 'building-wall', source: 'procedural-rule', label: '浅灰绿外壁',
    white: { color: '#e2e0da' },
    summer: { color: '#c9d7c3', roughness: 0.92, vertexColors: true },
  },
  summerWallBlueGray: {
    category: 'building-wall', source: 'procedural-rule', label: '蓝灰外壁',
    white: { color: '#e1e0dc' },
    summer: { color: '#c9d7df', roughness: 0.9, vertexColors: true },
  },
  summerRoofSlate: {
    category: 'building-roof', source: 'procedural-rule', label: '深灰瓦屋面',
    white: { color: '#d7d4cd' },
    summer: { color: '#7a8d9c', roughness: 0.78, vertexColors: true },
  },
  summerRoofTileBrown: {
    category: 'building-roof', source: 'procedural-rule', label: '棕灰瓦屋面',
    white: { color: '#d6d3cb' },
    summer: { color: '#a67d61', roughness: 0.8, vertexColors: true },
  },
  summerRoofGreen: {
    category: 'building-roof', source: 'procedural-rule', label: '灰绿色屋面',
    white: { color: '#d8d6cf' },
    summer: { color: '#7d9a86', roughness: 0.8, vertexColors: true },
  },
  summerEaveDarkWood: {
    category: 'building-trim', source: 'procedural-rule', label: '深色檐口',
    white: { color: '#d2d0ca' },
    summer: { color: '#8a6850', roughness: 0.82, vertexColors: true },
  },
  summerWindowFrame: {
    category: 'building-window', source: 'procedural-rule', label: '窗框',
    white: { color: '#d2d0cb' },
    summer: { color: '#f5f1e6', roughness: 0.62 },
  },
  summerWindowGlass: {
    category: 'building-window', source: 'procedural-rule', label: '窗玻璃',
    white: { color: '#deddd8' },
    summer: { color: '#6da4c0', roughness: 0.12, transparent: true, opacity: 0.62, depthWrite: false, vertexColors: true },
  },
  summerWindowGlassDark: {
    category: 'building-window', source: 'procedural-rule', label: '深色窗玻璃',
    white: { color: '#dad9d4' },
    summer: { color: '#4f88a6', roughness: 0.1, transparent: true, opacity: 0.66, depthWrite: false, vertexColors: true },
  },
  summerCurtainCream: {
    category: 'building-interior', source: 'art-interpretation', label: '米色窗帘',
    white: { color: '#d8d6d0' },
    summer: { color: '#f3ead4', roughness: 0.95, doubleSided: true, vertexColors: true },
  },
  summerCurtainBlue: {
    category: 'building-interior', source: 'art-interpretation', label: '浅蓝窗帘',
    white: { color: '#d7d6d1' },
    summer: { color: '#b7d4e4', roughness: 0.95, doubleSided: true, vertexColors: true },
  },
  summerCurtainWarm: {
    category: 'building-interior', source: 'art-interpretation', label: '暖色窗帘',
    white: { color: '#d5d3ce' },
    summer: { color: '#e8c598', roughness: 0.95, doubleSided: true, vertexColors: true },
  },
  summerGutter: {
    category: 'building-trim', source: 'procedural-rule', label: '檐沟与落水管',
    white: { color: '#cfcdc8' },
    summer: { color: '#707a80', roughness: 0.5, metalness: 0.25 },
  },
  summerWindowReveal: {
    category: 'building-window', source: 'procedural-rule', label: '窗洞侧壁',
    white: { color: '#d4d2cc' },
    summer: { color: '#d2cabb', roughness: 0.9, vertexColors: true },
  },
  summerRoomDark: {
    category: 'building-interior', source: 'art-rule', label: '浅室内阴面',
    white: { color: '#cccbc6' },
    summer: { color: '#6f7f8c', roughness: 0.96, vertexColors: true },
  },

  // 地形与道路
  summerTerrainGrass: {
    category: 'terrain', source: 'derived-from-source', label: '地表草地',
    white: { color: '#deddd8' },
    summer: { color: '#8bb568', roughness: 1.0, vertexColors: true },
  },
  summerTerrainEarth: {
    category: 'terrain', source: 'derived-from-source', label: '地表土坡',
    white: { color: '#dbd9d3' },
    summer: { color: '#b59a78', roughness: 1.0, vertexColors: true },
  },
  summerAsphalt: {
    category: 'road', source: 'art-interpretation', label: '沥青路面',
    white: { color: '#d0cfca' },
    summer: { color: '#6f787c', roughness: 0.96, vertexColors: true },
  },
  summerAsphaltCrossing: {
    category: 'road', source: 'art-interpretation', label: '道口路面',
    white: { color: '#d2d1cc' },
    summer: { color: '#666e71', roughness: 0.96, vertexColors: true },
  },
  summerRoadLine: {
    category: 'road-marking', source: 'art-interpretation', label: '路面标线',
    white: { color: '#e0ded8' },
    summer: { color: '#f6efd9', roughness: 0.85 },
  },
  summerConcrete: {
    category: 'roadside', source: 'art-interpretation', label: '路缘与排水盖',
    white: { color: '#d8d6cf' },
    summer: { color: '#c8c5ba', roughness: 0.94, vertexColors: true },
  },
  summerConcreteDark: {
    category: 'roadside', source: 'art-interpretation', label: '深色路缘',
    white: { color: '#cfcdc7' },
    summer: { color: '#8c8a82', roughness: 0.94, vertexColors: true },
  },
  summerConcreteWall: {
    category: 'retaining-wall', source: 'procedural-rule', label: '混凝土挡墙',
    white: { color: '#d9d7d0' },
    summer: { color: '#c9c6bb', roughness: 0.95, vertexColors: true },
  },
  summerStoneWall: {
    category: 'retaining-wall', source: 'procedural-rule', label: '块石挡墙',
    white: { color: '#d6d4cd' },
    summer: { color: '#a09a8b', roughness: 0.97, vertexColors: true },
  },
  summerWallJoint: {
    category: 'retaining-wall', source: 'procedural-rule', label: '挡墙伸缩缝与泄水孔',
    white: { color: '#c6c4be' },
    summer: { color: '#73736e', roughness: 0.95 },
  },
  summerGuardrail: {
    category: 'roadside', source: 'art-rule', label: '白色路侧护栏',
    white: { color: '#d5d3cd' },
    summer: { color: '#f2efe4', roughness: 0.58, metalness: 0.12 },
  },

  // 铁路、道口与电车
  summerBallast: {
    category: 'rail', source: 'art-interpretation', label: '道砟',
    white: { color: '#d0cfc9' },
    summer: { color: '#8d867a', roughness: 1.0, vertexColors: true },
  },
  summerRailSteel: {
    category: 'rail', source: 'procedural-rule', label: '钢轨',
    white: { color: '#c8c7c2' },
    summer: { color: '#8a9298', roughness: 0.32, metalness: 0.55 },
  },
  summerSleeper: {
    category: 'rail', source: 'art-interpretation', label: '枕木',
    white: { color: '#d0cfc9' },
    summer: { color: '#7a6552', roughness: 0.92, vertexColors: true },
  },
  summerCatenary: {
    category: 'rail', source: 'art-interpretation', label: '接触网与杆件',
    white: { color: '#c9c8c3' },
    summer: { color: '#6a7076', roughness: 0.48, metalness: 0.35 },
  },
  summerTrainGreen: {
    category: 'train', source: 'art-interpretation', label: '电车绿色车身',
    white: { color: '#d8d6d0' },
    summer: { color: '#3f9a68', roughness: 0.48, vertexColors: true },
  },
  summerTrainCream: {
    category: 'train', source: 'art-interpretation', label: '电车米色腰线',
    white: { color: '#dfddd7' },
    summer: { color: '#f4ecd5', roughness: 0.52, vertexColors: true },
  },
  summerTrainRoof: {
    category: 'train', source: 'art-interpretation', label: '电车车顶',
    white: { color: '#cfcdc8' },
    summer: { color: '#aab4b7', roughness: 0.68 },
  },
  summerTrainGlass: {
    category: 'train', source: 'art-interpretation', label: '电车车窗',
    white: { color: '#d8d7d2' },
    summer: { color: '#4f829d', roughness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, vertexColors: true },
  },
  summerTrainInterior: {
    category: 'train', source: 'art-interpretation', label: '车厢内色块',
    white: { color: '#d5d3cd' },
    summer: { color: '#d8c39c', roughness: 0.9, vertexColors: true },
  },
  summerTrainTrim: {
    category: 'train', source: 'art-interpretation', label: '电车门窗框与腰线',
    white: { color: '#d4d2cc' },
    summer: { color: '#3a8a60', roughness: 0.55 },
  },
  summerTrainUnderframe: {
    category: 'train', source: 'art-interpretation', label: '电车底架与转向架',
    white: { color: '#c8c7c2' },
    summer: { color: '#535b61', roughness: 0.74, vertexColors: true },
  },
  summerTrainLight: {
    category: 'train', source: 'art-interpretation', label: '电车前后灯',
    white: { color: '#dfddd7' },
    summer: { color: '#fff1c4', emissive: '#ffd98a', emissiveIntensity: 0.65, roughness: 0.5 },
  },
  summerCrossingYellow: {
    category: 'crossing', source: 'art-interpretation', label: '道口黄黑涂装',
    white: { color: '#d6d4ce' },
    summer: { color: '#f2c63f', roughness: 0.6 },
  },
  summerCrossingBlack: {
    category: 'crossing', source: 'art-interpretation', label: '道口黑色涂装',
    white: { color: '#c9c7c2' },
    summer: { color: '#3a3d3e', roughness: 0.66 },
  },
  summerSignalRed: {
    category: 'crossing', source: 'art-interpretation', label: '警示红灯',
    white: { color: '#d9d7d1' },
    summer: { color: '#ff5a48', emissive: '#ff2a1c', emissiveIntensity: 1.1, roughness: 0.4 },
  },
  summerSignalDark: {
    category: 'crossing', source: 'art-interpretation', label: '信号暗面',
    white: { color: '#cdcbc6' },
    summer: { color: '#3f4547', roughness: 0.55 },
  },

  // 植被
  summerLeafGreen: {
    category: 'vegetation', source: 'art-rule', label: '绣球与树叶',
    white: { color: '#dddcd7' },
    summer: { color: '#5d9e4d', roughness: 0.95, doubleSided: true, vertexColors: true },
  },
  summerLeafDeep: {
    category: 'vegetation', source: 'art-rule', label: '深绿叶',
    white: { color: '#d8d7d2' },
    summer: { color: '#3f7a45', roughness: 0.95, doubleSided: true, vertexColors: true },
  },
  summerTrunk: {
    category: 'vegetation', source: 'art-rule', label: '树干',
    white: { color: '#d2d0ca' },
    summer: { color: '#7a604c', roughness: 0.96, vertexColors: true },
  },
  summerHydrangeaBlue: {
    category: 'vegetation', source: 'art-rule', label: '蓝色绣球',
    white: { color: '#ddddd8' },
    summer: { color: '#7d9fe0', roughness: 0.85, doubleSided: true, vertexColors: true },
  },
  summerHydrangeaPurple: {
    category: 'vegetation', source: 'art-rule', label: '紫色绣球',
    white: { color: '#ddddd8' },
    summer: { color: '#a688d0', roughness: 0.85, doubleSided: true, vertexColors: true },
  },
  summerHydrangeaPink: {
    category: 'vegetation', source: 'art-rule', label: '粉色绣球',
    white: { color: '#ddddd8' },
    summer: { color: '#e39bb8', roughness: 0.85, doubleSided: true, vertexColors: true },
  },
  summerHydrangeaWhite: {
    category: 'vegetation', source: 'art-rule', label: '白色绣球',
    white: { color: '#e1e0db' },
    summer: { color: '#f1ecdf', roughness: 0.85, doubleSided: true, vertexColors: true },
  },
  summerHydrangeaStem: {
    category: 'vegetation', source: 'art-rule', label: '绣球枝茎',
    white: { color: '#cfcdc7' },
    summer: { color: '#6d7a4b', roughness: 0.95 },
  },
  summerPot: {
    category: 'roadside-prop', source: 'art-rule', label: '陶盆',
    white: { color: '#d1cfc9' },
    summer: { color: '#b77e5f', roughness: 0.9, vertexColors: true },
  },
  summerPotSoil: {
    category: 'roadside-prop', source: 'art-rule', label: '盆栽土面',
    white: { color: '#c9c7c2' },
    summer: { color: '#5c4a3d', roughness: 1.0 },
  },

  // 道边物件与杆线
  summerVendingRed: {
    category: 'roadside-prop', source: 'art-interpretation', label: '红色售货机机身',
    white: { color: '#d5d3cd' },
    summer: { color: '#d8483d', roughness: 0.5, vertexColors: true },
  },
  summerVendingDark: {
    category: 'roadside-prop', source: 'art-interpretation', label: '售货机取货口',
    white: { color: '#cac8c3' },
    summer: { color: '#333b40', roughness: 0.65 },
  },
  summerVendingLight: {
    category: 'roadside-prop', source: 'art-interpretation', label: '售货机灯箱与商品',
    white: { color: '#dedcd6' },
    summer: { color: '#fff4d6', emissive: '#ffedc0', emissiveIntensity: 0.55, roughness: 0.5 },
  },
  summerVendingProductA: {
    category: 'roadside-prop', source: 'art-interpretation', label: '商品色块 A',
    white: { color: '#d7d5cf' },
    summer: { color: '#e4695a', roughness: 0.6 },
  },
  summerVendingProductB: {
    category: 'roadside-prop', source: 'art-interpretation', label: '商品色块 B',
    white: { color: '#d7d5cf' },
    summer: { color: '#5a9bcf', roughness: 0.6 },
  },
  summerVendingProductC: {
    category: 'roadside-prop', source: 'art-interpretation', label: '商品色块 C',
    white: { color: '#d7d5cf' },
    summer: { color: '#f0cb55', roughness: 0.6 },
  },
  summerBikeFrame: {
    category: 'roadside-prop', source: 'art-interpretation', label: '自行车车架',
    white: { color: '#cbc9c3' },
    summer: { color: '#527b89', roughness: 0.45, metalness: 0.25 },
  },
  summerBikeTire: {
    category: 'roadside-prop', source: 'art-interpretation', label: '自行车轮胎',
    white: { color: '#c5c3bd' },
    summer: { color: '#2f3436', roughness: 0.9 },
  },
  summerSignWhite: {
    category: 'roadside-prop', source: 'art-interpretation', label: '街边标牌底',
    white: { color: '#dcdad4' },
    summer: { color: '#fbf7ea', roughness: 0.72 },
  },
  summerSignBlue: {
    category: 'roadside-prop', source: 'art-interpretation', label: '街边标牌蓝',
    white: { color: '#cdcbc5' },
    summer: { color: '#3a6fa5', roughness: 0.72 },
  },
  summerPoleGray: {
    category: 'utility', source: 'art-rule', label: '电线杆',
    white: { color: '#d3d1cb' },
    summer: { color: '#a5a199', roughness: 0.9, vertexColors: true },
  },
  summerWireDark: {
    category: 'utility', source: 'art-rule', label: '架空电线',
    white: { color: '#c6c4bf' },
    summer: { color: '#3f474e', roughness: 0.58 },
  },
  summerWireShadow: {
    category: 'utility', source: 'art-rule', label: '线影连续投影带',
    white: { color: '#a9a7a2', opacity: 0.18, transparent: true },
    summer: { color: '#455f7a', opacity: 0.16, transparent: true },
  },
  summerSea: {
    category: 'water', source: 'art-interpretation', label: '相模湾海面',
    white: { color: '#d2d5d6' },
    summer: { color: '#2f8fc4', roughness: 0.28, metalness: 0.05 },
  },
  summerIsland: {
    category: 'distant', source: 'art-interpretation', label: '远岛与海岬',
    white: { color: '#d0d0cc' },
    summer: { color: '#7fa3ba', roughness: 1.0, vertexColors: true },
  },
});

export const DEFAULT_SLOT_MATERIALS = Object.freeze({
  building: {
    wall: 'summerWallCream',
    roof: 'summerRoofSlate',
    eave: 'summerEaveDarkWood',
    windowFrame: 'summerWindowFrame',
    windowGlass: 'summerWindowGlass',
    curtain: 'summerCurtainCream',
    gutter: 'summerGutter',
    foundation: 'summerConcrete',
  },
  wall: { body: 'summerConcreteWall', cap: 'summerConcreteDark' },
  hydrangea: { leaf: 'summerLeafGreen', leafDeep: 'summerLeafDeep', flower: 'summerHydrangeaBlue', pot: 'summerPot' },
  tree: { trunk: 'summerTrunk', leaf: 'summerLeafGreen', leafDeep: 'summerLeafDeep' },
});

export function materialSummary(key) {
  const m = MATERIAL_CATALOG[key];
  if (!m) return null;
  return {
    key,
    category: m.category,
    source: m.source,
    label: m.label,
    whiteColor: m.white.color,
    summerColor: m.summer.color,
  };
}
