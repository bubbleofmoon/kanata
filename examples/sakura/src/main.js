import { duration, frame } from './tour.js';
import { neighbors } from './neighbors.js';
import { Ambience } from './sound.js';
import { finishing } from './finish.js';
import { petalWind } from './wind.js';
import { street } from './street.js';
import { town, utilities } from './town.js';
import { buildTrain, timetable } from './train.js';
import { railway } from './rail.js';
import { buildStation } from './station.js';
import { shopping } from './shops.js';
import { grow } from './garden.js';
import * as T from 'three';
import { Atlas, Painter, V } from './mesh.js';
import { engine } from './paint.js';
import { foot, move, road } from './world.js';
import { createFlowerQuest } from './flower.js';

const el = (x) => document.getElementById(x);
const qs = new URLSearchParams(location.search);
const fixed = qs.has('still');
const clamp = T.MathUtils.clamp;
const views = [
  ['商店街', 0.18, 32.1, -2.628, 3.5, 0.062],
  ['花店', -0.3, 26.1, 5.85, 23.96, 0.005],
  ['站前', -4.8, 18.9, -8.5, 8.52, 0.155],
  ['站台', -13.7, 3.94, -1, -0.15, 0.025],
  ['道口', -1.06, 6.93, 2.6, -0.56, 0.072],
];
const icons = {
  street: 'M4 20V10m16 0v10M2 9l2-6h16l2 6q-2 4-5 1-2 3-5 0-3 3-5 0-3 3-5-1ZM3 20h18M9 20v-6h6v6',
  flower:
    'M12 21c-3 0-5-4-2-7-6 5-11-3-5-5 2-1 4 0 5 1-5-9 9-9 4 0 7-6 12 4 5 5-3 0-4-1-5-1 3 3 1 7-2 7ZM11 12h2',
  station: 'M3 10l9-7 9 7M4 10v10h16V10M2 20h20M9 20v-6h6v6M11 9h2',
  train: 'M8 18l-3 3m11-3 3 3M5 15V6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3ZM5 11h14M8 14h.5M16 14h-.5M12 3v8',
  cross: 'M6 3l12 10M6 13 18 3M12 8v13m-5 0h10M4 16h4m8 0h4',
  mute: 'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6m3-9q6 6 0 12',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4l13 8-13 8Z',
  help: 'M12 21a9 9 0 1 1 .01 0M9.4 9a2.6 2.6 0 1 1 4.1 2.2C12 12 12 12.4 12 13.6M12 17h.01',
  screen: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
};
const icon = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[k] + '"/></svg>';
function button(parent, label, svg, action, visible = false) {
  const btn = document.createElement('button');
  if (parent === 'actions') btn.classList.add('pane');
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = icon(svg) + (visible ? label : '');
  btn.onclick = () => {
    btn.blur();
    action();
  };
  el(parent).append(btn);
  return btn;
}
function begin() {
  const canvas = el('view');
  const atlas = new Atlas();
  let low = qs.has('low') || (matchMedia('(pointer: coarse)').matches && !qs.has('high'));
  const { renderer, camera, scene, staticWorld, materials, u, bake } = engine(canvas, atlas, low);
  const b = new Painter(atlas, materials, staticWorld);
  road(b);
  street(b);
  buildStation(b);
  neighbors(b);
  grow(b);
  const storefronts = shopping(b, scene);
  town(b);
  utilities(b);
  const signals = railway(b, scene),
    train = buildTrain(b, scene);
  const petals = petalWind(scene, u);
  const render = finishing(renderer, scene, camera);
  renderer.info.autoReset = false;
  bake();
  const ambience = new Ambience();
  const updateWorld = (t) => {
    const state = timetable(t);
    train(state);
    signals(state);
    u.trainX.value = state.x;
    petals(state, low);
    ambience.tick(t, state, pos, paused);
  };
  const pos = V(),
    keys = new Set(),
    joy = { x: 0, z: 0 };
  let yaw = 0,
    pitch = 0,
    t = Number.isFinite(Number(qs.get('t') ?? 6)) ? Number(qs.get('t') ?? 6) : 6,
    paused = fixed,
    view = -1,
    tour = -1,
    look = null,
    joyPointer = null;
  const eye = 1.58;
  function clearMove() {
    keys.clear();
    joy.x = joy.z = 0;
    el('joy').firstElementChild.style.transform = '';
  }
  function stopJoy() {
    joyPointer = null;
    joy.x = joy.z = 0;
    el('joy').firstElementChild.style.transform = '';
  }
  function releaseJoy() {
    if (joyPointer != null) {
      const stick = el('joy');
      try {
        if (stick.hasPointerCapture(joyPointer)) stick.releasePointerCapture(joyPointer);
      } catch {}
      joyPointer = null;
    }
    joy.x = joy.z = 0;
    el('joy').firstElementChild.style.transform = '';
  }
  function releaseLook() {
    if (look) {
      try {
        if (canvas.hasPointerCapture(look.pointerId))
          canvas.releasePointerCapture(look.pointerId);
      } catch {}
      look = null;
    }
  }
  function clearInput() {
    clearMove();
    releaseJoy();
    releaseLook();
  }
  function jump(i) {
    if (tour >= 0) stopTour();
    view = i;
    const [, x, z, tx, tz, p] = views[i];
    pos.set(x, foot(x, z) + eye, z);
    yaw = Math.atan2(x - tx, z - tz);
    pitch = p;
    clearInput();
    clearToast();
    placeButtons.forEach((btn, k) => btn.classList.toggle('selected', i === k));
  }
  const placeButtons = views.map(([name], i) =>
    button('places', name, ['street', 'flower', 'station', 'train', 'cross'][i], () => jump(i), true)
  );
  el('crest').innerHTML =
    '<svg viewBox="-20 -20 40 40">' +
    Array.from(
      { length: 5 },
      (_, i) => '<path d="M0-3C-8-4-9-15-2-19L0-16 2-19C9-15 8-4 0-3" transform="rotate(' + i * 72 + ')"/>'
    ).join('') +
    '</svg>';
  let timer;
  function clearToast() {
    clearTimeout(timer);
    el('toast').style.opacity = 0;
    el('toast').textContent = '';
  }
  function toast(txt) {
    el('toast').textContent = txt;
    el('toast').style.opacity = 1;
    clearTimeout(timer);
    timer = setTimeout(() => (el('toast').style.opacity = 0), 3300);
  }
  const flower = createFlowerQuest({
    canvas,
    getPos: () => pos,
    getFlags: () => ({
      tour: tour >= 0,
      hidden: document.body.classList.contains('off'),
      output: qs.has('still') || qs.has('clean'),
    }),
    jump,
    clearInput,
    toast,
    clearToast,
  });
  function tourFrame(time) {
    const f = frame(time);
    pos.set(f.x, foot(f.x, f.z) + eye, f.z);
    t = f.time;
    yaw = f.yaw;
    pitch = f.pitch;
    if (view !== f.view) {
      view = f.view;
      placeButtons.forEach((btn, i) => btn.classList.toggle('selected', i === view));
    }
  }
  function stopTour() {
    if (tour < 0) return;
    tour = -1;
    tourButton.innerHTML = icon('play') + '导览';
    tourButton.setAttribute('aria-pressed', 'false');
    tourButton.classList.remove('active');
    document.body.classList.remove('tour');
    flower.update();
  }
  const tourButton = button(
    'actions',
    '导览',
    'play',
    () => {
      if (tour >= 0) {
        stopTour();
        return;
      }
      if (paused) pauseBtn.click();
      clearInput();
      clearToast();
      tour = 0;
      tourFrame(0);
      tourButton.innerHTML = '<span>结束导览</span>';
      tourButton.classList.add('active');
      tourButton.setAttribute('aria-pressed', 'true');
      document.body.classList.add('tour');
      flower.update();
      toast('拖动或移动即可接管镜头');
    },
    true
  );
  tourButton.id = 'tour';
  const audioBtn = button('actions', '环境音', 'mute', async () => {
    try {
      const on = await ambience.toggle();
      audioBtn.innerHTML = icon(on ? 'sound' : 'mute');
      audioBtn.classList.toggle('active', on);
      audioBtn.setAttribute('aria-pressed', String(on));
      toast(on ? '已开启环境音' : '已静音');
    } catch {
      toast('当前浏览器无法播放环境音');
    }
  });
  const pauseBtn = button('actions', '暂停时间', 'pause', () => {
    paused = !paused;
    pauseBtn.innerHTML = icon(paused ? 'play' : 'pause');
    pauseBtn.classList.toggle('active', paused);
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.title = paused ? '继续时间' : '暂停时间';
    toast(paused ? '时间已暂停 · 仍可自由走动' : '时间继续');
  });
  if (document.fullscreenEnabled)
    button('actions', '全屏', 'screen', () =>
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    );
  function help(open) {
    el('hint').hidden = !open;
    clearInput();
    if (open) el('close').focus();
    else canvas.focus();
  }
  button('actions', '操作与设置', 'help', () => help(true));
  el('close').onclick = () => help(false);
  el('hint').onclick = (e) => {
    if (e.target === el('hint')) help(false);
  };
  el('replay').onclick = () => {
    help(false);
    jump(4);
    t = 0;
    if (paused) pauseBtn.click();
  };
  function size() {
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        low ? 1.2 : 2,
        Math.sqrt((low ? 910000 : 2810000) / (innerWidth * innerHeight))
      )
    );
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 1 ? 71 : 55;
    camera.updateProjectionMatrix();
    el('quality').textContent = low ? '切至高清' : '切至流畅';
  }
  el('quality').onclick = () => {
    low = !low;
    size();
    help(false);
    toast(low ? '流畅画质' : '高清画质');
  };
  size();
  window.addEventListener('resize', size);
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    clearInput();
    if (document.hidden && ambience.enabled) ambience.ctx.suspend();
    else if (ambience.enabled) ambience.ctx.resume();
  });
  const toggle = () => {
    document.body.classList.toggle('off');
    el('hud').inert = document.body.classList.contains('off');
    flower.update();
  };
  canvas.addEventListener('dblclick', toggle);
  window.addEventListener('keydown', (e) => {
    if (!el('hint').hidden) {
      if (e.code === 'Escape') help(false);
      return;
    }
    if (flower.handleModalKey(e)) return;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.code === 'Space' && e.target.tagName === 'BUTTON') return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') {
      flower.interact();
      return;
    }
    if (e.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Escape'].includes(e.code)) stopTour();
    if (e.code === 'KeyG') tourButton.click();
    if (e.key >= '1' && e.key <= '5' && e.key.length === 1) jump(+e.key - 1);
    if (e.code === 'KeyR') jump(0);
    if (e.code === 'KeyH') toggle();
    if (e.code === 'KeyM') audioBtn.click();
    if (e.code === 'Space') pauseBtn.click();
    if (e.code === 'KeyB') u.white.value = 1 - u.white.value;
    if (e.code === 'KeyT') el('replay').click();
    if (e.code === 'Escape' && document.body.classList.contains('off')) toggle();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointerdown', (e) => {
    if (look) return;
    stopTour();
    canvas.setPointerCapture(e.pointerId);
    look = e;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (look?.pointerId !== e.pointerId) return;
    yaw -= (e.clientX - look.clientX) * 0.0037;
    pitch = clamp(pitch - (e.clientY - look.clientY) * 0.0037, -1.42, 1.42);
    look = e;
  });
  canvas.addEventListener('lostpointercapture', (e) => {
    if (look?.pointerId === e.pointerId) look = null;
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (look?.pointerId !== e.pointerId) return;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {}
    look = null;
  });
  const stick = el('joy');
  function drag(e) {
    if (!stick.hasPointerCapture(e.pointerId)) return;
    const r = stick.getBoundingClientRect(),
      x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const d = Math.max(32, Math.hypot(x, y));
    joy.x = x / d;
    joy.z = y / d;
    stick.firstElementChild.style.transform = 'translate(' + joy.x * 31 + 'px,' + joy.z * 31 + 'px)';
  }
  stick.onpointerdown = (e) => {
    stopTour();
    joyPointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    drag(e);
  };
  stick.onpointermove = drag;
  stick.onpointercancel = (e) => {
    if (joyPointer !== e.pointerId) return;
    try {
      if (stick.hasPointerCapture(e.pointerId)) stick.releasePointerCapture(e.pointerId);
    } catch {}
    stopJoy();
  };
  stick.onlostpointercapture = (e) => {
    if (joyPointer === e.pointerId) stopJoy();
  };

  function walk(dt) {
    const k = (code) => +keys.has(code);
    yaw += (k('ArrowLeft') - k('ArrowRight')) * dt * 1.62;
    pitch = clamp(pitch + (k('ArrowUp') - k('ArrowDown')) * dt, -1.42, 1.42);
    const x = k('KeyD') - k('KeyA') + joy.x,
      z = k('KeyS') - k('KeyW') + joy.z;
    const v = (dt * (k('ShiftLeft') || k('ShiftRight') ? 4.8 : 2.45)) / Math.max(1, Math.hypot(x, z));
    if (x || z)
      move(
        pos,
        v * (x * Math.cos(yaw) + z * Math.sin(yaw)),
        v * (-x * Math.sin(yaw) + z * Math.cos(yaw)),
        b.blocks
      );
    pos.y += (foot(pos.x, pos.z) + eye - pos.y) * (1 - Math.exp(-dt * 17));
  }
  function draw() {
    u.tick.value = t;
    camera.position.copy(pos);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    storefronts(pos);
    updateWorld(t);
    flower.update();
    renderer.info.reset();
    render(low || qs.has('plain'));
  }
  let last = performance.now();
  function run(now) {
    const dt = Math.max(0, Math.min(0.1, (now - last) * 0.001));
    last = now;
    if (tour >= 0) {
      if (!paused) tour += dt;
      tourFrame(tour);
      if (tour >= duration) stopTour();
    } else {
      if (!paused) t += dt;
      walk(dt);
    }
    draw();
    requestAnimationFrame(run);
  }
  if (qs.has('clean') || qs.has('still')) document.body.classList.add('noquest');
  if (qs.has('clean')) toggle();
  jump(clamp((Math.trunc(Number(qs.get('v'))) || 1) - 1, 0, 4));
  u.white.value = qs.has('white') ? 1 : 0;
  if (qs.has('test')) {
    window.walkthrough = {
      blocks: b.blocks,
      views,
      async soundtrack() {
        const rate = 44100,
          ctx = new OfflineAudioContext(1, Math.ceil(rate * duration), rate);
        const sound = new Ambience();
        sound.create(ctx);
        sound.enabled = true;
        sound.master.gain.setValueAtTime(0, 0);
        sound.master.gain.linearRampToValueAtTime(0.84, 0.68);
        sound.master.gain.setValueAtTime(0.84, duration - 1.2);
        sound.master.gain.linearRampToValueAtTime(0, duration - 0.04);
        for (let i = 0; i < duration * 30; i++) {
          const f = frame(i / 30);
          sound.tick(f.time, timetable(f.time), f, false, i / 30);
        }
        const audio = await ctx.startRendering();
        const bytes = new Uint8Array(audio.getChannelData(0).buffer);
        let raw = '';
        for (let j = 0; j < bytes.length; j += 24576)
          raw += btoa(String.fromCharCode(...bytes.subarray(j, j + 24576)));
        return raw;
      },
      tourFrame(seconds) {
        tourFrame(seconds);
        draw();
      },
      jpeg(seconds) {
        tourFrame(seconds);
        draw();
        return canvas.toDataURL('image/jpeg', 0.956).split(',')[1];
      },
      pose(i, time = t, custom = {}) {
        jump(i - 1);
        t = time;
        pos.x = custom.x ?? pos.x;
        pos.z = custom.z ?? pos.z;
        pos.y = foot(pos.x, pos.z) + eye;
        yaw = custom.yaw ?? yaw;
        pitch = custom.pitch ?? pitch;
        draw();
      },
      step(dx, dz) {
        move(pos, dx, dz, b.blocks);
        pos.y = foot(pos.x, pos.z) + eye;
        draw();
      },
      update(seconds) {
        t = seconds;
        draw();
      },
      info() {
        return {
          pos: pos.toArray(),
          yaw,
          pitch,
          t,
          paused,
          view,
          tour,
          low,
          triangles: renderer.info.render.triangles,
          calls: renderer.info.render.calls,
          atlas: [atlas.x, atlas.y + atlas.row],
          blocks: b.blocks.length,
          flower: flower.status(),
        };
      },
    };
  }
  if (qs.has('tour')) tourButton.click();
  draw();
  document.body.classList.add('ready');
  if (!fixed) requestAnimationFrame(run);
  if (!qs.has('clean') && !fixed)
    toast(
      matchMedia('(pointer:coarse)').matches ? '左侧摇杆移动 · 拖动画面环视' : 'WASD 移动　拖动环视　H 隐藏界面'
    );
}
try {
  begin();
} catch (ex) {
  el('loading').textContent = '未能启动场景。请在支持 WebGL 2 的浏览器中打开。';
  console.error(ex);
  throw ex;
}
