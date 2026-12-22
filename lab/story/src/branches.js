import { createTaskStore, RECIPIENT_NAMES } from './task-store.js';
import { createStory } from './runtime.js';
import { assets } from './assets.generated.js';

const taskStore = createTaskStore();
const story = createStory(assets.storyJson, taskStore);
const transcriptEl = document.getElementById('transcript');
const choicesEl = document.getElementById('choices');
const stateEl = document.getElementById('state');
let ready = false;
let collapsed = false;

function render() {
  const v = story.view();
  transcriptEl.innerHTML = '';
  for (const line of v.transcript) {
    const div = document.createElement('div');
    div.className = 'line';
    div.textContent = line.text;
    transcriptEl.appendChild(div);
  }
  choicesEl.innerHTML = '';
  v.choices.forEach((c, i) => {
    const btn = document.createElement('button');
    btn.textContent = `[${i + 1}] ${c.text}`;
    btn.dataset.choiceIndex = String(i);
    btn.addEventListener('click', () => choose(i));
    choicesEl.appendChild(btn);
  });
  if (v.ended) {
    const div = document.createElement('div');
    div.className = 'line';
    div.textContent = '—— 结束 ——';
    choicesEl.appendChild(div);
  }
  const s = v.state;
  stateEl.textContent =
    `节点: ${v.nodeId}  结束: ${v.ended ? '是' : '否'}  收起: ${v.hidden ? '是' : '否'}\n` +
    `任务状态（唯一来源）: 阶段=${s.phase}  已领取=${s.accepted}  收花人=${s.recipient ? RECIPIENT_NAMES[s.recipient] + '(' + s.recipient + ')' : '未选'}  已交付=${s.delivered}\n` +
    `回信: ${s.letters.join(',') || '无'}  已读: ${s.seenLetters.join(',') || '无'}\n` +
    `计数: 领取尝试/成功=${taskStore.stats().pickupCount}  交付成功=${taskStore.stats().deliveryCount}\n` +
    `知识变量: ${JSON.stringify(v.vars)}  历史深度: ${v.historyDepth}\n` +
    `意图记录: ${JSON.stringify(story.intentResults().slice(-4))}`;
}
function choose(indexOrText) {
  story.choose(indexOrText);
  render();
  return story.view();
}
function back() {
  const res = story.back();
  render();
  return res;
}
function collapse() {
  collapsed = true;
  document.body.classList.add('collapsed');
  story.hide();
  render();
  return story.view();
}
function expand() {
  collapsed = false;
  document.body.classList.remove('collapsed');
  story.show();
  render();
  return story.view();
}
function restart() {
  story.restartConversation();
  render();
  return story.view();
}
function newSession() {
  // 仅演示用：重置任务状态到未接取
  const fresh = createTaskStore();
  const s = fresh.getState();
  taskStore.replaceStateForLoad({ ...s });
  story.restartConversation();
  render();
  return story.view();
}
document.getElementById('back').addEventListener('click', back);
document.getElementById('collapse').addEventListener('click', collapse);
document.getElementById('expand').addEventListener('click', expand);
document.getElementById('restart').addEventListener('click', restart);
document.getElementById('new-session').addEventListener('click', newSession);
document.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') (collapsed ? expand : collapse)();
  if (['1', '2', '3', '4', '5'].includes(e.key)) {
    const idx = Number(e.key) - 1;
    if (story.view().choices[idx]) choose(idx);
  }
});

window.storyApp = {
  ready: false,
  view: () => story.view(),
  state: () => taskStore.getState(),
  choose,
  back,
  collapse,
  expand,
  restart,
  newSession,
  info: () => ({
    ready,
    contentVersion: assets.contentVersion,
    compiled: assets.storyJson,
    view: story.view(),
    taskStats: taskStore.stats(),
  }),
};
story.start();
render();
ready = true;
window.storyApp.ready = true;
document.body.classList.add('ready');
