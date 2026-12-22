import { foot } from './world.js';

const EYE = 1.58;

// 交互区以工单试站点为起点，沿用现有碰撞后的玩家位置与脚下高度。
export const FLOWER_TARGETS = {
  counter: { x: 6.68, z: 25.8, r: 0.65 },
  bench: { x: -15.74, z: 17.55, r: 0.65 },
  platform: { x: -11.36, z: 2.93, r: 0.65 },
};

export const FLOWER_RECIPIENTS = {
  bench: {
    id: 'bench',
    title: '站前长椅上的乘客',
    short: '长椅乘客',
    where: '站前广场长椅正面',
    situation: '在长椅上等妹妹放学，想给妹妹一个惊喜。',
    action: '把花交给站前长椅上的乘客',
    route: '去站前广场长椅正面',
    wrong: '走错了。这束花要送给站前长椅上的乘客，请从站台返回站前广场。',
    letterTitle: '来自站前长椅的回信',
    letterTo: '给站前长椅上等妹妹放学的乘客',
    letter:
      '我总在这张长椅上等妹妹放学。谢谢你的花，今天她一出站，就能一眼找见我了。',
  },
  platform: {
    id: 'platform',
    title: '站台的旅人',
    short: '站台旅人',
    where: '站台候车区',
    situation: '第一次要去外地工作，明天就要离开故乡。',
    action: '把花交给站台的旅人',
    route: '穿过站房闸机向左，到站台候车区',
    wrong: '走错了。这束花要送给站台候车区的旅人，请穿过站房闸机前往站台。',
    letterTitle: '来自站台旅人的回信',
    letterTo: '给站台上第一次去外地工作的旅人',
    letter:
      '明天就要在新城开始第一份工作了。我会把这束花放在新家的窗边。谢谢你，让我带走了故乡的春天。',
  },
};

export function flowerZoneAt(x, z, y, eye = EYE) {
  if (Math.abs(y - (foot(x, z) + eye)) > 0.3) return null;
  const inShop = x > 5.25 && x < 10.6 && z > 20.55 && z < 27.45;
  const near = (t) => Math.hypot(x - t.x, z - t.z) <= t.r;
  if (inShop && near(FLOWER_TARGETS.counter)) return 'counter';
  if (near(FLOWER_TARGETS.bench)) return 'bench';
  if (near(FLOWER_TARGETS.platform)) return 'platform';
  return null;
}

export function createFlowerModel() {
  let stage = 'idle';
  let recipient = null;
  const snapshot = () => ({
    stage,
    recipient,
    bouquets: stage === 'held' ? 1 : 0,
    letter: stage === 'delivered' ? recipient : null,
  });
  return {
    snapshot,
    pickup() {
      if (stage !== 'idle') return false;
      stage = 'held';
      recipient = null;
      return true;
    },
    choose(id) {
      if (stage !== 'held' || recipient || !FLOWER_RECIPIENTS[id]) return false;
      recipient = id;
      return true;
    },
    deliver(id) {
      if (stage !== 'held' || !recipient || recipient !== id) return false;
      stage = 'delivered';
      return true;
    },
    reset() {
      stage = 'idle';
      recipient = null;
    },
  };
}

const icon =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21c-3 0-5-4-2-7-6 5-11-3-5-5 2-1 4 0 5 1-5-9 9-9 4 0 7-6 12 4 5 5-3 0-4-1-5-1 3 3 1 7-2 7ZM11 12h2"/></svg>';

export function createFlowerQuest({
  canvas,
  getPos,
  getFlags,
  jump,
  clearInput,
  toast,
  clearToast,
}) {
  const el = (id) => document.getElementById(id);
  const model = createFlowerModel();
  const panels = {
    pick: el('pickPanel'),
    letter: el('letterPanel'),
    confirm: el('confirmPanel'),
  };
  const boxes = [panels.pick, panels.letter, panels.confirm];
  let dialog = null;
  let confirmFrom = null;
  let openedAt = 0;
  let lastZone = null;
  let lastWrong = null;
  let renderKey = '';
  let actionLabel = null;

  function guarded(fn) {
    return (event) => {
      // 新面板打开后的第二下点击不能穿透选择、关信或取消。
      if (
        event?.detail > 0 &&
        Number.isFinite(openedAt) &&
        performance.now() - openedAt < 340
      )
        return;
      fn(event);
    };
  }

  function focusCanvas() {
    clearInput();
    if (typeof canvas.focus === 'function') canvas.focus({ preventScroll: true });
  }

  function show(name, focusId) {
    for (const panel of boxes) panel.hidden = true;
    if (name === 'confirm' && confirmFrom === 'letter') panels.letter.hidden = false;
    panels[name].hidden = false;
    dialog = name;
    openedAt = performance.now();
    clearInput();
    const target = el(focusId);
    if (target && typeof target.focus === 'function')
      target.focus({ preventScroll: true });
  }

  function hideAll() {
    for (const panel of boxes) panel.hidden = true;
    dialog = null;
    confirmFrom = null;
  }

  function closeDialog() {
    hideAll();
    focusCanvas();
    update();
  }

  function openPick() {
    const s = model.snapshot();
    if (dialog || s.stage !== 'held' || s.recipient) return;
    const flags = getFlags();
    if (flags.output || flags.tour || flags.hidden) return;
    show('pick', 'choose-bench');
    update();
  }

  function choose(id) {
    if (!model.choose(id)) return;
    hideAll();
    const r = FLOWER_RECIPIENTS[id];
    toast('已选定：' + r.title + '。' + r.route + '。');
    focusCanvas();
    update();
  }

  function openLetter() {
    const s = model.snapshot();
    if (dialog || s.stage !== 'delivered' || !s.recipient) return;
    const r = FLOWER_RECIPIENTS[s.recipient];
    el('letterTitle').textContent = r.letterTitle;
    el('letterTo').textContent = r.letterTo;
    el('letterBody').textContent = r.letter;
    show('letter', 'letter-close');
    update();
  }

  function requestReplay(source) {
    if (dialog === 'confirm') return;
    const flags = getFlags();
    if (flags.output || flags.tour || flags.hidden) return;
    confirmFrom = source === 'letter' && dialog === 'letter' ? 'letter' : null;
    show('confirm', 'confirm-cancel');
    update();
  }

  function cancelConfirm() {
    if (dialog !== 'confirm') return;
    el('confirmPanel').hidden = true;
    if (confirmFrom === 'letter') {
      panels.letter.hidden = false;
      dialog = 'letter';
      confirmFrom = null;
      openedAt = performance.now();
      const back = el('letter-replay');
      back.focus({ preventScroll: true });
    } else {
      dialog = null;
      focusCanvas();
    }
    update();
  }

  function confirmReplay() {
    if (dialog !== 'confirm') return;
    hideAll();
    model.reset();
    lastZone = null;
    lastWrong = null;
    renderKey = '';
    clearInput();
    clearToast();
    jump(0);
    update();
    if (typeof canvas.focus === 'function') canvas.focus({ preventScroll: true });
  }

  function visibleButtons(panel) {
    return [...panel.querySelectorAll('button')].filter(
      (btn) => !btn.hidden && !btn.closest('[hidden]')
    );
  }

  function handleModalKey(e) {
    if (!dialog) return false;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (dialog === 'confirm') cancelConfirm();
      else closeDialog();
      return true;
    }
    if (e.code === 'Tab') {
      const panel = panels[dialog];
      const list = visibleButtons(panel);
      if (!list.length) {
        e.preventDefault();
        return true;
      }
      const current = list.indexOf(document.activeElement);
      let next;
      if (e.shiftKey) next = current <= 0 ? list.length - 1 : current - 1;
      else next = current < 0 || current === list.length - 1 ? 0 : current + 1;
      e.preventDefault();
      list[next].focus({ preventScroll: true });
      return true;
    }
    // 面板独占焦点，屏蔽移动、导览、跳转、隐藏界面与 E 连发。
    return true;
  }

  function interact() {
    const flags = getFlags();
    if (flags.output || flags.tour || flags.hidden || dialog) return false;
    const pos = getPos();
    const zone = flowerZoneAt(pos.x, pos.z, pos.y);
    const s = model.snapshot();
    if (s.stage === 'idle') {
      if (zone === 'counter') {
        if (!model.pickup()) return false;
        update();
        show('pick', 'choose-bench');
        update();
        return true;
      }
      if (zone === 'bench' || zone === 'platform') {
        toast('先沿坡往下，进右手的原田花店取花。');
      }
      return false;
    }
    if (s.stage === 'held') {
      if (!s.recipient) {
        if (zone === 'bench' || zone === 'platform')
          toast('请先从任务栏选择收花人。');
        return false;
      }
      if (zone === s.recipient) {
        if (!model.deliver(s.recipient)) return false;
        update();
        openLetter();
        return true;
      }
      if ((zone === 'bench' || zone === 'platform') && zone !== s.recipient) {
        toast(FLOWER_RECIPIENTS[s.recipient].wrong);
      }
      return false;
    }
    return false;
  }

  function update() {
    const flags = getFlags();
    const pos = getPos();
    const s = model.snapshot();
    const zone = flowerZoneAt(pos.x, pos.z, pos.y);
    lastZone = zone;
    const blocked = flags.output || flags.tour || flags.hidden || Boolean(dialog);
    const wrong =
      !blocked &&
      s.stage === 'held' &&
      s.recipient &&
      (zone === 'bench' || zone === 'platform') &&
      zone !== s.recipient
        ? s.recipient
        : null;
    if (!blocked && wrong && wrong !== lastWrong)
      toast(FLOWER_RECIPIENTS[wrong].wrong);
    lastWrong = blocked ? null : wrong;

    let label = null;
    if (!blocked) {
      if (s.stage === 'idle' && zone === 'counter') label = '取花';
      else if (
        s.stage === 'held' &&
        s.recipient &&
        zone === s.recipient
      )
        label = FLOWER_RECIPIENTS[s.recipient].action;
    }
    actionLabel = label;

    let title = '';
    let next = '';
    let warning = '';
    if (s.stage === 'idle') {
      title = '去原田花店取花';
      next = '沿坡下行，走进右手的花店。在柜台前点「取花」或按 E。';
    } else if (s.stage === 'held' && !s.recipient) {
      title = '选择收花人';
      next = '花还在手里。想好了就点「选择收花人」。';
    } else if (s.stage === 'held') {
      const r = FLOWER_RECIPIENTS[s.recipient];
      title = '送给' + r.title;
      next =
        zone === s.recipient
          ? '找到对方了，点交花按钮或按 E。'
          : r.route + '。靠近后点交花按钮或按 E。';
      if (wrong) warning = '走错了。这束花要送给' + r.title + '（' + r.where + '）。';
    } else {
      const r = FLOWER_RECIPIENTS[s.recipient || 'bench'];
      title = '已送给' + r.title;
      next = '回信已送出，可继续漫游，或从任务栏重读同一封信。';
    }

    const key = [
      s.stage,
      s.recipient || '',
      flags.output ? 'o' : '',
      flags.tour ? 't' : '',
      flags.hidden ? 'h' : '',
      dialog || '',
      label || '',
      zone || '',
      wrong || '',
      title,
      next,
      warning,
      s.stage === 'delivered' ? r_letter(s.recipient) : '',
    ].join('|');
    if (key !== renderKey) {
      renderKey = key;
      const bag = el('q-bag');
      bag.className =
        'q-bag' +
        (s.stage === 'held' ? ' has' : s.stage === 'delivered' ? ' used' : '');
      bag.innerHTML =
        icon +
        '<span>' +
        (s.stage === 'idle'
          ? '未持花'
          : s.stage === 'held'
            ? '持花 1 束'
            : '已送出') +
        '</span>';
      el('q-title').textContent = title;
      el('q-next').textContent = next;
      const warn = el('q-warn');
      warn.textContent = warning;
      warn.hidden = !warning;
      el('q-choose').hidden = !(s.stage === 'held' && !s.recipient);
      el('q-read').hidden = s.stage !== 'delivered';
      el('q-replay').hidden = s.stage === 'idle';
      const act = el('act');
      const labelNode = el('act-label');
      if (label) {
        labelNode.textContent = label;
        act.hidden = false;
      } else {
        act.hidden = true;
        labelNode.textContent = '';
      }
    }
  }

  function r_letter(recipient) {
    return recipient ? FLOWER_RECIPIENTS[recipient].letter : '';
  }

  function status() {
    const flags = getFlags();
    const pos = getPos();
    return {
      ...model.snapshot(),
      zone: flowerZoneAt(pos.x, pos.z, pos.y),
      dialog,
      action: actionLabel,
      near: lastZone,
      tour: Boolean(flags.tour),
      hidden: Boolean(flags.hidden),
      output: Boolean(flags.output),
    };
  }

  el('act').onclick = () => {
    interact();
    if (typeof el('act').blur === 'function') el('act').blur();
  };
  el('q-choose').onclick = () => openPick();
  el('q-read').onclick = () => openLetter();
  el('q-replay').onclick = () => requestReplay('bar');
  el('choose-bench').onclick = guarded(() => choose('bench'));
  el('choose-platform').onclick = guarded(() => choose('platform'));
  el('pick-close').onclick = guarded(() => closeDialog());
  el('pickPanel').onclick = guarded((e) => {
    if (e.target === el('pickPanel')) closeDialog();
  });
  el('letter-close').onclick = guarded(() => closeDialog());
  el('letterPanel').onclick = guarded((e) => {
    if (e.target === el('letterPanel')) closeDialog();
  });
  el('letter-replay').onclick = guarded(() => requestReplay('letter'));
  el('confirm-cancel').onclick = guarded(() => cancelConfirm());
  el('confirm-ok').onclick = guarded(() => confirmReplay());
  el('confirmPanel').onclick = guarded((e) => {
    if (e.target === el('confirmPanel')) cancelConfirm();
  });

  return { update, interact, handleModalKey, status };
}
