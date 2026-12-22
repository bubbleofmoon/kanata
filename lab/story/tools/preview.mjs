import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileFile, preflight } from './compiler.mjs';
import { createTaskStore } from '../src/task-store.js';
import { createStory } from '../src/runtime.js';
import { finalizeCompiled } from './compile.mjs';

export function runScript(compiled, scriptName = 'bench') {
  const taskStore = createTaskStore();
  const story = createStory(compiled, taskStore);
  story.start();
  const choiceLog = [];
  const nodesSeen = [];
  function choose(substr) {
    const v = story.view();
    nodesSeen.push(v.nodeId);
    const options = v.choices.map((c) => c.text);
    const target = v.choices.find((c) => c.text.includes(substr));
    if (!target) throw new Error(`在节点 ${v.nodeId} 找不到选项「${substr}」，可用: ${options.join(' | ')}`);
    choiceLog.push({ node: v.nodeId, available: options, picked: target.text, line: target.line });
    const next = story.choose(target.index);
    return next;
  }
  function chooseIndex(index) {
    const v = story.view();
    nodesSeen.push(v.nodeId);
    const options = v.choices.map((c) => c.text);
    if (!v.choices[index]) throw new Error(`节点 ${v.nodeId} 没有索引 ${index} 的选项: ${options.join(' | ')}`);
    const picked = v.choices[index];
    choiceLog.push({ node: v.nodeId, available: options, picked: picked.text, line: picked.line });
    return story.choose(index);
  }
  if (scriptName === 'bench') {
    choose('去站前长椅');
    choose('把花束交给长椅乘客');
  } else if (scriptName === 'platform') {
    choose('去站台候车人');
    choose('把花束交给站台候车人');
  } else if (scriptName === 'order-bench-first') {
    choose('去站前长椅');
    choose('先聊聊');
    choose('回到街口');
    choose('去站台候车人');
    choose('先聊聊');
    choose('回到街口');
    choose('去站前长椅');
    choose('把花束交给长椅乘客');
  } else if (scriptName === 'order-platform-first') {
    choose('去站台候车人');
    choose('先聊聊');
    choose('回到街口');
    choose('去站前长椅');
    choose('先聊聊');
    choose('回到街口');
    choose('去站台候车人');
    choose('把花束交给站台候车人');
  } else if (scriptName === 'edit-hub-after-deliver') {
    choose('去站前长椅');
    choose('把花束交给长椅乘客');
    story.goToNode('hub');
    const hubChoices = story.view().choices.map((c) => c.text);
    return { script: scriptName, hubChoicesAfterDeliver: hubChoices, state: taskStore.getState(), stats: taskStore.stats(), choiceLog, nodesSeen: [...nodesSeen, 'hub'], endingNode: story.view().nodeId };
  } else {
    throw new Error('未知脚本: ' + scriptName);
  }
  const v = story.view();
  nodesSeen.push(v.nodeId);
  return {
    script: scriptName,
    transcript: v.transcript.map((t) => t.text),
    choiceLog,
    choices: v.choices.map((c) => c.text),
    state: taskStore.getState(),
    stats: taskStore.stats(),
    ended: v.ended,
    endingNode: v.nodeId,
    hubChoicesAfterDeliver: undefined,
    events: story.events(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let source = null;
  let jsonFile = null;
  let script = 'bench';
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') source = resolve(args[++i]);
    else if (args[i] === '--json') jsonFile = resolve(args[++i]);
    else if (args[i] === '--script') script = args[++i];
    else throw new Error('未知参数: ' + args[i]);
  }
  let compiled;
  if (jsonFile) compiled = JSON.parse(await readFile(jsonFile, 'utf8'));
  else {
    const file = source || resolve(import.meta.dirname, '..', 'content', 'flowers.story');
    compiled = finalizeCompiled(await compileFile(file));
  }
  const check = preflight(compiled);
  if (!check.ok) {
    console.error(JSON.stringify(check, null, 2));
    process.exit(1);
  }
  const result = runScript(compiled, script);
  console.log(JSON.stringify(result, null, 2));
}
