import {
  clamp,
  along,
  nodes,
  path,
  length,
  distances,
  features,
  coast,
  rail,
  buildings,
  widths,
} from './geo.js';

const TAU = Math.PI * 2;
const labelNames = ['日坂坡顶', '坡道上段', '沿海下坡', '电车小径', '道口前'];
const el = (id) => document.getElementById(id);

function renderMap(canvas, wide) {
  const w = canvas.width,
    h = canvas.height;
  const cache = document.createElement('canvas');
  cache.width = w;
  cache.height = h;
  const cx = wide ? w * 0.478 : w * 0.53,
    cz = wide ? h * 0.649 : h * 0.651;
  const k = wide ? 2.103 : 1.643;
  const project = ([x, z]) => [cx + x * k, cz + z * k];
  const g = cache.getContext('2d');
  function polygon(points, col, l = 0) {
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(...project(p)) : g.moveTo(...project(p))));
    if (l) {
      g.lineWidth = l;
      g.strokeStyle = col;
      g.stroke();
    } else {
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
  }
  function circle(pt, r, c) {
    g.beginPath();
    g.fillStyle = c;
    g.arc(...project(pt), r, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#bde4ec';
  g.fillRect(0, 0, w, h);
  const shoreline = coast.slice().sort((a, b) => a[0] - b[0]);
  polygon([[-300, -280], ...shoreline, [300, -280]], '#e0e8d8');
  polygon(shoreline, '#fff3ce', k * 3);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const { footprint } of buildings) {
    polygon(footprint, '#c1cbbe');
    polygon(footprint, '#adb9ae', 1);
  }
  for (const f of features) {
    if (f.type !== 'road') continue;
    const width = k * ({ trunk: 9.4, tertiary: 6.54, ...widths }[f.kind] || 1.48);
    polygon(f.points, '#c8c9b6', width + 2);
    polygon(f.points, '#fffdf5', width);
  }
  polygon(rail, '#707c83', 5.1);
  g.setLineDash([5, 6]);
  polygon(rail, '#f9f8ed', 1.71);
  g.setLineDash([]);
  polygon(path, '#fafefa', 13);
  polygon(path, '#428e8b', 7);
  for (const p of path) {
    circle(p, 6.24, '#205e61');
    circle(p, 3.78, '#fff8e0');
  }
  if (wide) {
    g.font = 'bold 20px "Microsoft YaHei", sans-serif';
    g.fillStyle = '#365864';
    g.strokeStyle = '#fffffff0';
    g.lineWidth = 5;
    for (const [t, x, z] of [
      ['日坂', 7, -82],
      ['道口', 11, -6],
      ['国道134号', -83, 24],
      ['江之电', -84, -12],
    ]) {
      const a = project([x, z]);
      g.strokeText(t, ...a);
      g.fillText(t, ...a);
    }
  }
  const c = canvas.getContext('2d');
  function draw(m, bearing) {
    c.drawImage(cache, 0, 0);
    c.save();
    const [x, z] = project(along(m));
    c.translate(x, z);
    c.rotate((bearing * Math.PI) / 180);
    c.fillStyle = '#15847f42';
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 55, -2.19, -0.95);
    c.fill();
    c.beginPath();
    c.moveTo(0, -20);
    c.lineTo(-13, 13);
    c.lineTo(0, 8);
    c.lineTo(13, 13);
    c.closePath();
    c.strokeStyle = '#fcfffa';
    c.lineJoin = 'round';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = '#d75a32';
    c.fill();
    c.restore();
    if (!wide) {
      c.beginPath();
      c.arc(w / 2, h / 2, w / 2 - 5, 0, TAU);
      c.strokeStyle = '#fdfbf3';
      c.lineWidth = 10;
      c.stroke();
    }
    c.fillStyle = '#294e5a';
    c.font = 'bold 24px system-ui';
    c.textAlign = 'center';
    c.fillText('N', wide ? w - 28 : w * 0.739, wide ? 38 : 57);
  }
  function select(pageX, pageY) {
    const bounds = canvas.getBoundingClientRect(),
      px = ((pageX - bounds.left) / bounds.width) * w,
      py = ((pageY - bounds.top) / bounds.height) * h;
    let best = Infinity,
      value = 0;
    for (let j = 1; j < path.length; j++) {
      const [x, z] = project(path[j - 1]),
        [u, v] = project(path[j]),
        dx = u - x,
        dz = v - z;
      const t = clamp(((px - x) * dx + (py - z) * dz) / (dx * dx + dz * dz));
      const e = Math.hypot(px - x - t * dx, py - z - t * dz);
      if (e < best) {
        value = distances[j - 1] + t * (distances[j] - distances[j - 1]);
        best = e;
      }
    }
    return value;
  }
  return { draw, select };
}

export function navigation(go) {
  const mini = renderMap(el('map'), false),
    full = renderMap(el('routeMap'), true);
  const expanded = el('mapWide'),
    seek = el('seek'),
    railBar = el('rail');
  seek.max = length;
  seek.oninput = () => go(Number(seek.value), false);
  function toggle(open) {
    expanded.hidden = !open;
    el('mapButton').hidden = open;
    el('hint').style.opacity = 0;
    document.body.classList.toggle('mapped', open);
    if (Number.isFinite(lastM)) full.draw(lastM, lastBearing);
  }
  el('mapButton').onclick = () => toggle(true);
  el('fold').onclick = () => toggle(false);
  const selector = el('routeMap');
  function pointTo(e) {
    if (selector.hasPointerCapture(e.pointerId)) go(full.select(e.clientX, e.clientY), false);
  }
  selector.onpointerdown = (e) => {
    selector.setPointerCapture(e.pointerId);
    pointTo(e);
  };
  selector.onpointermove = pointTo;
  const items = nodes.map(({ m }, i) => {
    const mark = document.createElement('i');
    mark.style.left = (100 * m) / length + '%';
    railBar.append(mark);
    const btn = document.createElement('button');
    btn.innerHTML = '<span>' + labelNames[i] + '</span><span>' + m.toFixed(1) + ' m</span>';
    btn.onclick = () => {
      go(m, true);
      toggle(false);
    };
    el('stops').append(btn);
    return { mark, btn };
  });
  let lastM = NaN,
    lastBearing = NaN;
  return {
    close() {
      if (expanded.hidden) return false;
      toggle(false);
      return true;
    },
    update(m, bearing, altitude) {
      if (m === lastM && bearing === lastBearing) return;
      const i = distances.reduce((a, v, j) => (Math.abs(m - v) < Math.abs(m - distances[a]) ? j : a), 0);
      if (m !== lastM) {
        el('place').textContent = labelNames[i];
        el('distance').innerHTML = m.toFixed(1) + ' <em>/ ' + length.toFixed(1) + ' m</em>';
        seek.value = m;
        railBar.style.setProperty('--p', (100 * m) / length + '%');
        el('backPoint').disabled = m < 0.001;
        el('nextPoint').disabled = m > length - 0.001;
        items.forEach(({ mark, btn }, j) => {
          mark.classList.toggle('pass', m >= distances[j]);
          btn.classList.toggle('active', i === j);
        });
      }
      el('bearing').firstElementChild.style.transform = 'rotate(' + -bearing + 'deg)';
      const heading = ((Math.round(bearing) % 360) + 360) % 360;
      el('alt').textContent = altitude.toFixed(1) + ' m · ' + heading + '°';
      (expanded.hidden ? mini : full).draw(m, bearing);
      if (expanded.hidden === false) mini.draw(m, bearing);
      lastM = m;
      lastBearing = bearing;
    },
  };
}
