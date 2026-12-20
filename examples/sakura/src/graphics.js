import { TAU, sin, rng } from './mesh.js';
const gothic = '"Yu Gothic","Hiragino Kaku Gothic ProN","Noto Sans SC","Microsoft YaHei",sans-serif';
const mincho = '"Yu Mincho","Noto Serif SC","Songti SC",serif';
export function type(g, txt, x, y, size, color = '#fff', max = 9999, serif = false, weight = 700) {
  g.font = weight + ' ' + size + 'px ' + (serif ? mincho : gothic);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(txt, x, y, max);
}
export function dot(g, x, y, r, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
export function blossom(g, x, y, s, c = '#fff4ea', center = '#f2b173') {
  g.save();
  g.translate(x, y);
  g.fillStyle = c;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-s * 0.74, -s * 0.33, -s * 0.39, -s * 1.07, -s * 0.105, -s);
    g.lineTo(0, -s * 0.79);
    g.lineTo(s * 0.105, -s);
    g.bezierCurveTo(s * 0.39, -s * 1.07, s * 0.74, -s * 0.33, 0, 0);
    g.fill();
    g.rotate(TAU / 5);
  }
  dot(g, 0, 0, s * 0.19, center);
  g.restore();
}
export function textArt(b, text, fg, bg = '', ratio = 3, sub = '', serif = false, logo = false) {
  const key = [text, fg, bg, ratio, sub, serif, logo].join('|');
  const w = Math.round(Math.min(640, 152 * ratio)),
    h = Math.round(w / ratio);
  return b.art.draw(key, w, h, (g, w, h) => {
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    const left = logo ? h * 0.96 : 0;
    if (logo) blossom(g, h * 0.51, h * 0.49, h * 0.33, '#e8849c', '#fff6d1');
    const x = (w + left) * 0.5;
    type(g, text, x, h * (sub ? 0.396 : 0.535), h * (sub ? 0.58 : 0.72), fg, (w - left) * 0.91, serif);
    if (sub) type(g, sub, x, h * 0.807, h * 0.173, fg, (w - left) * 0.89, false);
  });
}
export function label(b, x, y, z, w, h, txt, fg, bg = '', sub = '', serif = false, logo = false, mode = 1) {
  b.face(x, y, z, w, h, textArt(b, txt, fg, bg, w / h, sub, serif, logo), 0xffffff, mode);
}
export function poster(b, id) {
  const palettes = [
    ['#2488a2', '#b5eff1', 'ラムネ', '海辺サイダー'],
    ['#da798d', '#ffefda', 'さくら', '春の和菓子'],
    ['#335580', '#e1dcf0', '海へ。', '春の一日乗車券'],
    ['#51895c', '#e0ed9f', '新茶', '山の香り'],
    ['#d79145', '#fff8c7', '焼きたて', '毎朝七時から'],
  ];
  const [bg, fg, title, desc] = palettes[id % palettes.length];
  return b.art.draw('poster' + id, 152, 222, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 2;
    g.strokeRect(6, 6, w - 12, h - 12);
    dot(g, 74, 115, 49, fg);
    type(g, title, 76, 40, 36, '#fff8e3', 126, true);
    if (id === 0 || id === 3) {
      g.fillStyle = bg;
      g.fillRect(60, 107, 29, 46);
      g.fillRect(66, 86, 17, 29);
      g.fillStyle = '#fffbeb';
      g.fillRect(61, 119, 27, 21);
      g.fillRect(65, 80, 19, 8);
      for (let j = 0; j < 12; j++) dot(g, 108 + sin(j * 8) * 12, 83 + j * 6, 1 + (j % 4), 'white');
    } else if (id === 2) {
      dot(g, 90, 95, 13, '#ff9b75');
      g.fillStyle = '#7ac7de';
      g.fillRect(15, 120, 122, 35);
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(34, 121);
      g.lineTo(57, 89);
      g.lineTo(96, 121);
      g.fill();
    } else blossom(g, 75, 116, 38, bg);
    type(g, desc, 76, 191, 16, fg, 125);
  });
}
export function schedule(b) {
  return b.art.draw('timetable', 320, 180, (g, w, h) => {
    g.fillStyle = '#fff8e7';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d5453';
    g.fillRect(0, 0, w, 35);
    type(g, '桜沢駅　時刻表   Timetable', 161, 19, 19, 'white');
    const r = rng(133);
    for (let i = 0; i < 8; i++) {
      if (i % 2 === 0) {
        g.fillStyle = '#c1d9d7';
        g.fillRect(0, 36 + i * 17, w, 17);
      }
      type(g, '' + (8 + i), 15, 45 + i * 17, 13, '#61495e');
      for (let j = 0; j < 10; j++)
        type(g, '' + Math.floor(r(0, 6) + 6 * j), 42 + j * 29, 45 + i * 17, 12, j % 4 ? '#344963' : '#b65444');
    }
  });
}
