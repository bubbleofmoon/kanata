import { length, distances } from './geo.js';
import { navigation } from './map.js';
import notice from '../../../NOTICE';
import license from '../../../LICENSE';
import threeLicense from '../node_modules/three/LICENSE';

const art = {
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19',
  spring:
    'M12 21c-3 0-5-4-2-7-6 5-11-3-5-5 2-1 4 0 5 1-5-9 9-9 4 0 7-6 12 4 5 5-3 0-4-1-5-1 3 3 1 7-2 7ZM11 12h2',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
  play: 'M7 4l13 8-13 8Z',
  pause: 'M8 5v14M16 5v14',
  cube: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10',
  train: 'M8 18l-3 3m11-3 3 3M5 15V6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3ZM5 11h14M8 14h.5M16 14h-.5',
  info: 'M12 21a9 9 0 1 1 .01 0M9.4 9a2.6 2.6 0 1 1 4.1 2.2C12 12 12 12.4 12 13.6M12 17h.01',
  screen: 'M4 9V4h5m6 0h5M20 4v5M4 15v5h5m6 0h5v-5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  locate: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v5m0 10v5M2 12h5m10 0h5',
  close: 'M5 5l14 14M5 19 19 5',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  quality: 'M3 4h18v13H3ZM8 21h8m-4-4v4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  art[k] +
  '" ' +
  (k === 'play' ? 'fill="currentColor"' : '') +
  '/></svg>';
const el = (id) => document.getElementById(id);
function button(parent, id, name, svg, fn, caption = '') {
  const b = document.createElement('button');
  el(parent).append(b);
  b.id = id;
  b.title = name;
  b.setAttribute('aria-label', name);
  if (parent === 'menu' || parent === 'left') b.classList.add('glass');
  if (caption) b.classList.add('label');
  b.onclick = () => {
    b.blur();
    fn();
  };
  b.innerHTML = icon(svg) + (caption ? '<span>' + caption + '</span>' : '');
  return b;
}

export function interfaceFor(app) {
  const canvas = el('view'),
    hud = el('hud'),
    help = el('settings'),
    keys = new Set();
  let look = null,
    press = 0,
    timer,
    stamp,
    stampStart;
  let previousSpring, previousTour;
  const flash = (text) => {
    clearTimeout(timer);
    el('hint').textContent = text;
    el('hint').style.opacity = 1;
    timer = setTimeout(() => (el('hint').style.opacity = 0), 3200);
  };
  const clear = () => {
    look = null;
    press = 0;
    keys.clear();
  };
  const go = (s, reset = true) => {
    clear();
    app.takeControl();
    app.set(s);
    if (reset) app.face();
  };
  const nav = navigation(go);
  const close = () => {
    if (help.open) help.close();
    canvas.focus();
  };
  const clean = (hide = !document.body.classList.contains('clean')) => {
    document.body.classList.toggle('clean', hide);
    hud.inert = hide;
  };
  const home = () => {
    clear();
    close();
    clean(false);
    nav.close();
    app.home();
  };
  const enter = () => {
    clear();
    app.enter();
  };
  const select = (d) => {
    let s;
    if (d > 0) s = distances.find((v) => v > app.m + 0.005) ?? length;
    else s = distances.findLast((v) => v < app.m - 0.005) ?? 0;
    go(s);
  };
  const season = button(
    'menu',
    'season',
    '切换春樱与夏日',
    'sun',
    () => {
      app.takeControl();
      app.season();
      flash(app.spring ? '春日 · 樱吹雪' : '夏日 · 绣球花');
    },
    '夏日'
  );
  const guide = button(
    'menu',
    'tour',
    '自动导览',
    'play',
    () => {
      clear();
      nav.close();
      app.guide();
      if (app.touring) flash('拖动或按方向键接管镜头');
    },
    '导览'
  );
  const audioBtn = button('menu', 'sound', '环境音', 'mute', async () => {
    try {
      const on = await app.audio.toggle();
      audioBtn.innerHTML = icon(on ? 'sound' : 'mute');
      audioBtn.setAttribute('aria-pressed', String(on));
      audioBtn.classList.toggle('active', on);
      flash(on ? '环境音已开启' : '已静音');
    } catch {
      flash('当前浏览器无法播放音频');
    }
  });
  const style = button('menu', 'style', '白模与彩色对照', 'cube', () => {
    app.style();
    style.setAttribute('aria-pressed', String(app.white));
    style.classList.toggle('active', app.white);
    flash(app.white ? '白模 · 查看几何与遮挡' : '已恢复彩色街景');
  });
  if (document.fullscreenEnabled)
    button('menu', 'screen', '全屏', 'screen', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        flash('当前浏览器不支持全屏');
      }
    });
  button('menu', 'help', '操作与来源', 'info', () => {
    clear();
    help.showModal();
  });
  el('notices').textContent = notice + '\n' + license + '\nThree.js\n' + threeLicense;
  el('close').innerHTML = icon('close');
  el('close').onclick = close;
  el('fold').innerHTML = icon('close');
  help.addEventListener('click', (e) => {
    if (e.target === help) {
      const box = help.getBoundingClientRect();
      if (e.clientX < box.left || e.clientY < box.top || e.clientX > box.right || e.clientY > box.bottom)
        close();
    }
  });
  button('left', 'world', '返回地球', 'globe', home);
  const compass = button('left', 'bearing', '朝海回正', 'locate', () => {
    app.takeControl();
    app.face();
  });
  compass.innerHTML =
    '<svg viewBox="0 0 24 24" style="stroke:none"><path fill="#de674b" d="M12 1L18 12H6Z"/><path fill="#214a53" d="M12 23L18 12H6Z"/><circle cx="12" cy="12" r="2" fill="white"/></svg>';
  const showTrain = () => {
    close();
    go(Math.min(length, 84.85));
    app.train();
  };
  button('options', 'replay', '道口看车', 'train', showTrain, '道口看车');
  const pause = button(
    'options',
    'pause',
    '暂停时间',
    'pause',
    () => {
      close();
      app.pause();
      flash(app.paused ? '已暂停时间，仍可走动' : '时间继续');
    },
    '暂停时间'
  );
  const quality = button(
    'options',
    'quality',
    '切换画质',
    'quality',
    () => {
      app.quality();
      close();
      flash(app.low ? '流畅画质' : '高清画质');
    },
    '流畅画质'
  );
  button('options', 'planet', '返回地球', 'globe', home, '返回地球');
  function hold(dir, name, id, svg) {
    const btn = button('left', id, name, svg, () => {});
    btn.onpointerdown = (e) => {
      btn.setPointerCapture(e.pointerId);
      app.takeControl();
      press = dir;
      stamp = performance.now();
      stampStart = app.m;
    };
    btn.onlostpointercapture = () => {
      if (press === dir && performance.now() - stamp < 160 && Math.abs(app.m - stampStart) < 0.35)
        app.set(stampStart + 0.5 * dir);
      press = 0;
    };
    btn.onkeydown = (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        app.takeControl();
        press = dir;
      }
    };
    btn.onkeyup = btn.onblur = () => (press = 0);
  }
  hold(1, '前进', 'advance', 'up');
  hold(-1, '后退', 'retreat', 'down');
  el('backPoint').innerHTML = icon('prev');
  el('nextPoint').innerHTML = icon('next');
  el('backPoint').onclick = () => select(-1);
  el('nextPoint').onclick = () => select(1);
  el('seek').onchange = (e) => e.currentTarget.blur();
  el('enter').innerHTML += ' ' + icon('arrow');
  el('enter').onclick = enter;
  el('pin').onclick = enter;
  button('earthMenu', 'locate', '定位镰仓', 'locate', () => app.globe.focus());
  button('earthMenu', 'zoomOut', '缩小地球', 'minus', () => app.globe.zoomBy(0.72));
  button('earthMenu', 'zoomIn', '放大地球', 'plus', () => {
    if (app.globe.zoomBy(1.42) >= 2.795) enter();
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (look || app.flying) return;
    app.takeControl();
    canvas.setPointerCapture(e.pointerId);
    look = e;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== look?.pointerId || app.flying) return;
    const dx = e.clientX - look.clientX,
      dy = e.clientY - look.clientY;
    if (app.onEarth) app.globe.pan(dx, dy);
    else app.turn((dx * 0.228) / app.zoom, (-dy * 0.004) / app.zoom);
    look = e;
  });
  canvas.onlostpointercapture = () => {
    look = null;
  };
  canvas.addEventListener('dblclick', () => {
    if (!app.onEarth && !app.flying) clean();
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const scale = Math.exp(-e.deltaY * 0.00116);
      if (app.onEarth) {
        if (app.globe.zoomBy(scale) >= 2.798 && scale > 1) enter();
      } else if (!app.flying) {
        app.takeControl();
        app.focus(scale);
      }
    },
    { passive: false }
  );
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => {
    clear();
    if (app.audio.enabled) {
      if (document.hidden) app.audio.ctx.suspend();
      else app.audio.ctx.resume();
    }
  });
  window.addEventListener('keydown', (e) => {
    const k = e.code;
    if (help.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (app.onEarth) {
      if (e.target.tagName !== 'BUTTON' && k === 'Enter') enter();
      if (k === 'KeyR') app.globe.focus();
      if (k.startsWith('Arrow'))
        app.globe.pan(
          (k === 'ArrowLeft' ? 1 : k === 'ArrowRight' ? -1 : 0) * 5,
          (k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0) * 5
        );
      return;
    }
    if (k === 'Escape') {
      if (app.touring) {
        app.takeControl();
        return;
      }
      if (document.body.classList.contains('clean')) {
        clean(false);
        return;
      }
      if (!nav.close()) home();
      return;
    }
    if (app.flying) return;
    if ((e.target.tagName === 'BUTTON' && (k === 'Enter' || k === 'Space')) || e.target.tagName === 'INPUT')
      return;
    if (k.startsWith('Arrow') || k === 'Space') e.preventDefault();
    if (k.startsWith('Arrow') || ['KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(k)) app.takeControl();
    keys.add(k);
    if (e.repeat) return;
    if (k === 'KeyR') compass.click();
    if (k === 'KeyB') style.click();
    if (k === 'KeyT') showTrain();
    if (k === 'KeyG') guide.click();
    if (k === 'KeyH') clean();
    if (k === 'KeyM') audioBtn.click();
    if (k === 'KeyJ') season.click();
    if (k === 'Space') pause.click();
    if (/^Digit[1-5]$/.test(k)) go(distances[Number(k[5]) - 1]);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  function input(dt) {
    if (app.flying || help.open || app.touring || app.onEarth) return;
    const has = (a, b) => Number(keys.has(a) || keys.has(b));
    const dir = press || has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
    if (dir) app.set(app.m + dir * dt * (has('ShiftLeft', 'ShiftRight') ? 7.3 : 4.41));
    const t = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
    if (t) app.turn(t * dt * 86, 0);
  }
  let lastPaused, lastLow, lastMode;
  function sync() {
    if (app.mode !== lastMode) {
      hud.hidden = app.mode !== 'street';
      el('earth').hidden = !app.onEarth;
      canvas.ariaLabel = app.onEarth ? '地球 · 可拖动旋转' : '镰仓日坂三维街景';
      lastMode = app.mode;
    }
    if (app.mode !== 'street') return;
    if (previousSpring !== app.spring) {
      previousSpring = app.spring;
      season.classList.toggle('spring', app.spring);
      season.innerHTML =
        icon(app.spring ? 'spring' : 'sun') + '<span>' + (app.spring ? '春樱' : '夏日') + '</span>';
      season.setAttribute('aria-pressed', String(app.spring));
    }
    if (previousTour !== app.touring) {
      previousTour = app.touring;
      guide.classList.toggle('active', app.touring);
      guide.setAttribute('aria-pressed', String(app.touring));
      guide.innerHTML =
        icon(app.touring ? 'close' : 'play') + '<span>' + (app.touring ? '结束' : '导览') + '</span>';
      document.body.classList.toggle('touring', app.touring);
    }
    if (lastPaused !== app.paused) {
      lastPaused = app.paused;
      pause.innerHTML = icon(app.paused ? 'play' : 'pause') + (app.paused ? '继续时间' : '暂停时间');
    }
    if (lastLow !== app.low) {
      lastLow = app.low;
      quality.innerHTML = icon('quality') + (app.low ? '切至高清' : '切至流畅');
    }
    nav.update(app.m, app.bearing, app.altitude);
  }
  return { clear, clean, sync, input, flash, blocked: () => help.open };
}
