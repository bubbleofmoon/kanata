import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { compileSource, preflight, compileFile, parseExpression } from './compiler.mjs';
import { finalizeCompiled } from './compile.mjs';
import { runScript } from './preview.mjs';
import { createTaskStore } from '../src/task-store.js';
import { createStory } from '../src/runtime.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const STORY = join(REPO, 'lab', 'story');
const OUT = join(REPO, 'test-results', 'actors', 'C06');
await mkdir(OUT, { recursive: true });
const sourcePath = join(STORY, 'content', 'flowers.story');
const source = await readFile(sourcePath, 'utf8');
const compiled = finalizeCompiled(await compileFile(sourcePath));
const pre = preflight(compiled);

const report = {
  content: {
    file: 'lab/story/content/flowers.story',
    bytes: Buffer.byteLength(source),
    lines: source.split('\n').length,
    nodes: compiled.nodes.length,
    stableNodeIds: compiled.nodes.map((n) => n.id),
    knowledgeVariables: compiled.variables,
    preflight: pre,
    contentVersion: compiled.contentVersion,
    inkUsed: false,
    inkNote: '离线环境未安装 ink/inklecate/inkjs，且不允许下载软件；使用自制同类分支工具',
  },
  branches: {},
  orders: {},
  returnHideRepeat: null,
  mutations: [],
  editTest: null,
  browserNote: '本机 DSH Windows 沙箱阻止 Chrome，branches.html 离线页面已构建但真实浏览器 DOM/点击未执行；Node 运行同一编译 JSON 与同一 runtime 模块',
};

assert.ok(pre.ok, '默认剧本应通过预检');
assert.equal(compiled.nodes.length, 21);

// 1) 两条分支与两封不同回信
const defaultBench = runScript(compiled, 'bench');
const defaultPlatform = runScript(compiled, 'platform');
for (const [name, res, recipient] of [
  ['bench', defaultBench, 'bench'],
  ['platform', defaultPlatform, 'platform'],
]) {
  assert.equal(res.state.phase, 'delivered');
  assert.equal(res.state.recipient, recipient);
  assert.equal(res.state.delivered, true);
  assert.equal(res.state.letters.length, 1);
  assert.equal(res.state.letters[0], recipient);
  assert.equal(res.stats.pickupCount, 1);
  assert.equal(res.stats.deliveryCount, 1);
  assert.equal(res.ended, true);
  assert.equal(res.endingNode, 'ending-delivered');
  report.branches[name] = {
    recipient: res.state.recipient,
    letters: res.state.letters,
    pickupCount: res.stats.pickupCount,
    deliveryCount: res.stats.deliveryCount,
    choices: res.choiceLog,
    endingNode: res.endingNode,
    transcript: res.transcript,
  };
}
const letterBench = defaultBench.transcript.filter((t) => t.includes('回信')).join('\n');
const letterPlatform = defaultPlatform.transcript.filter((t) => t.includes('回信')).join('\n');
report.branches.lettersDiffer = letterBench !== letterPlatform;
assert.ok(letterBench.includes('樱花准时到站'));
assert.ok(letterPlatform.includes('刚好赶上想见的人'));
assert.notEqual(letterBench, letterPlatform);
// 选择前可知信息在首个选择前已出现
const firstChoiceIndex = defaultBench.transcript.findIndex((t) => t.includes('花束交给你了'));
assert.ok(firstChoiceIndex >= 0 && defaultBench.transcript[firstChoiceIndex].includes('交付后不能改选'));
assert.ok(defaultBench.choiceLog[0].line > 0);
report.branches.preKnownInfo = {
  lineBeforeFirstChoice: defaultBench.transcript[defaultBench.transcript.indexOf(defaultBench.transcript.find((t) => t.includes('花束交给你了')))],
  firstChoiceLine: defaultBench.choiceLog[0].line,
  firstAvailableChoices: defaultBench.choiceLog[0].available,
};

// 2) 两种顺序逐一走通
for (const [name, script, recipient] of [
  ['benchFirst', 'order-bench-first', 'bench'],
  ['platformFirst', 'order-platform-first', 'platform'],
]) {
  const res = runScript(compiled, script);
  assert.equal(res.state.recipient, recipient);
  assert.equal(res.state.delivered, true);
  assert.equal(res.stats.pickupCount, 1);
  assert.equal(res.stats.deliveryCount, 1);
  assert.equal(res.ended, true);
  report.orders[name] = {
    script,
    choices: res.choiceLog.map((c) => ({ node: c.node, picked: c.picked })),
    transcriptLines: res.transcript.length,
    recipient: res.state.recipient,
    endingNode: res.endingNode,
    stats: res.stats,
    visitedBothTalk: res.transcript.some((t) => t.includes('想起很久以前')) && res.transcript.some((t) => t.includes('认真听广播')),
  };
  assert.equal(report.orders[name].visitedBothTalk, true, name + ' 应先后与两位乘客对话');
}

// 3) 返回、暂时收起、重复对话不重复给花或交付
{
  const store = createTaskStore();
  const story = createStory(compiled, store);
  story.start();
  story.choose('去站前长椅');
  story.choose('把花束交给长椅乘客');
  const afterDeliver = story.view();
  const statsBefore = store.stats();
  const deliveredState = store.getState();
  const intentCountBefore = story.intentResults().length;
  // 返回
  const backRes = story.back();
  const afterBack = story.view();
  assert.ok(backRes.ok);
  assert.equal(afterBack.state.phase, 'delivered');
  assert.equal(store.stats().deliveryCount, 1);
  // 暂时收起/显示
  const hiddenView = story.hide();
  assert.equal(hiddenView.hidden, true);
  assert.equal(hiddenView.state.phase, 'delivered');
  const transcriptHidden = hiddenView.transcript.length;
  const shownView = story.show();
  assert.equal(shownView.hidden, false);
  assert.equal(shownView.transcript.length, transcriptHidden);
  assert.equal(store.stats().deliveryCount, 1);
  // 重复对话：重新开始对话与再次进入节点
  story.restartConversation();
  const afterRestart = story.view();
  const benchAgain = story.goToNode('bench');
  assert.equal(store.stats().deliveryCount, 1);
  assert.equal(store.stats().pickupCount, 1);
  const deliverDirect = story.goToNode('deliver-bench');
  assert.equal(store.stats().deliveryCount, 1);
  assert.equal(store.stats().pickupCount, 1);
  assert.equal(store.getState().recipient, 'bench');
  assert.equal(store.getState().letters.length, 1);
  // 已读回信后重复进入不改状态
  store.markLetterSeen('bench');
  const readOnce = store.markLetterSeen('bench');
  assert.equal(readOnce, false);
  report.returnHideRepeat = {
    afterDeliver: { node: afterDeliver.nodeId, state: deliveredState, stats: statsBefore, intents: intentCountBefore },
    afterBack: { node: afterBack.nodeId, state: afterBack.state, stats: store.stats() },
    afterHideShow: { hidden: shownView.hidden, transcriptLength: shownView.transcript.length, stats: store.stats() },
    afterRestartConversation: { node: afterRestart.nodeId, state: afterRestart.state, stats: store.stats() },
    afterBenchAgain: { node: benchAgain.nodeId, state: benchAgain.state, stats: store.stats() },
    afterDirectDeliverEffect: { node: deliverDirect.nodeId, state: deliverDirect.state, stats: store.stats() },
    intentResults: story.intentResults(),
    readLetterIdempotent: readOnce === false,
    singleAuthority: {
      compiledTaskVars: compiled.variables.filter((v) => v.startsWith('state.') || v.includes('flower') || v.includes('deliver')),
      storeState: store.getState(),
    },
  };
  assert.deepEqual(
    compiled.variables.filter((v) => v.startsWith('state.') || v.includes('flower') || v.includes('deliver')),
    []
  );
}

// 4) 副本植入缺失跳转、死路、不可达、条件冲突，定位到可编辑行
function expectError(mutatedSource, code, expectedLineSubstring) {
  const comp = compileSource(mutatedSource, 'mutated.story');
  const check = preflight(comp);
  const hit = check.errors.find((e) => e.code === code);
  assert.ok(hit, `植入 ${code} 后应检出，实际: ${JSON.stringify(check.errors)}`);
  const lines = mutatedSource.split('\n');
  assert.equal(lines[hit.line - 1], hit.lineText, `${code} 行号应指向可编辑台词行`);
  if (expectedLineSubstring) assert.ok(hit.lineText.includes(expectedLineSubstring), `${code} 定位文本应包含 ${expectedLineSubstring}`);
  return { code, line: hit.line, lineText: hit.lineText, message: hit.message, node: hit.node, allCodes: check.errors.map((e) => e.code) };
}
let mutated = source.replace('* [先聊聊] -> bench-talk', '* [先聊聊] -> bench-talk-missing');
report.mutations.push({
  name: 'missing-jump',
  ...expectError(mutated, 'MISSING_JUMP', 'bench-talk-missing'),
});
mutated = source.replace(
  '委托完成：花束已经交到选定的收花人手中，回信也已送达花店。\n-> END',
  '委托完成：花束已经交到选定的收花人手中，回信也已送达花店。\n'
);
report.mutations.push({
  name: 'dead-end',
  ...expectError(mutated, 'DEAD_END', '委托完成'),
});
mutated = source + '\n=== orphan ===\n这是一条没有入口的台词。\n-> END\n';
report.mutations.push({
  name: 'unreachable',
  ...expectError(mutated, 'UNREACHABLE_NODE', '=== orphan ==='),
});
mutated = source.replace(
  '* [查看结局] -> ending if state.phase == "delivered"',
  '* [查看结局] -> ending if state.phase == "delivered" && unknown_flag'
);
report.mutations.push({
  name: 'unknown-condition-variable',
  ...expectError(mutated, 'INVALID_CONDITION', 'unknown_flag'),
});
mutated = source.replace(
  '* [去站前长椅] -> bench if state.phase != "delivered"',
  '* [去站前长椅] -> bench if state.phase != "delivered"\n* [去站前长椅] -> bench if state.phase != "delivered"'
);
report.mutations.push({
  name: 'duplicate-choice',
  ...expectError(mutated, 'DUPLICATE_CHOICE', '去站前长椅'),
});

// 5) 作者独立修改一句台词与一个触发条件，重建并比较预演
{
  const editDir = join(REPO, '.scratch', 'story-edit');
  const editSourcePath = join(editDir, 'flowers.story');
  const editOutDir = join(editDir, 'dist');
  await mkdir(editDir, { recursive: true });
  const oldLine = '长椅乘客：谢谢你，这束花让我想起很久以前收到的信。';
  const newLine = '长椅乘客：谢谢你，这束花让我想起旧信件里的春天。';
  const oldCond = '* [查看结局] -> ending if state.phase == "delivered"';
  const newCond = '* [查看结局] -> ending if state.phase == "delivered" && knows_bench';
  assert.ok(source.includes(oldLine) && source.includes(oldCond));
  const tEdit0 = performance.now();
  const editedSource = source.replace(oldLine, newLine).replace(oldCond, newCond);
  await writeFile(editSourcePath, editedSource);
  const editMs = performance.now() - tEdit0;
  const editedCompiled = finalizeCompiled(compileSource(editedSource, editSourcePath));
  const editedPre = preflight(editedCompiled);
  assert.ok(editedPre.ok, '修改后的剧本应通过预检');
  const tBuild0 = performance.now();
  execFileSync(
    process.execPath,
    [join(STORY, 'tools', 'build.mjs'), '--source', editSourcePath, '--out-dir', editOutDir, '--only', 'branches'],
    { cwd: REPO, stdio: 'ignore' }
  );
  const buildMs = performance.now() - tBuild0;
  const editedHtml = await readFile(join(editOutDir, 'branches.html'), 'utf8');
  const editedJson = JSON.parse(await readFile(join(editOutDir, 'story.json'), 'utf8'));
  const defaultHtml = await readFile(join(STORY, 'dist', 'branches.html'), 'utf8');
  const defaultJsonBytes = (await readFile(join(STORY, 'dist', 'story.json'))).length;
  const editedJsonBytes = (await readFile(join(editOutDir, 'story.json'))).length;
  const defaultBenchEdited = runScript(editedCompiled, 'bench');
  const editHubDefault = runScript(compiled, 'edit-hub-after-deliver');
  const editHubEdited = runScript(editedCompiled, 'edit-hub-after-deliver');
  // 当玩家先与长椅乘客聊过，修改后的条件应允许查看结局
  const store2 = createTaskStore();
  const story2 = createStory(editedCompiled, store2);
  story2.start();
  story2.choose('去站前长椅');
  story2.choose('先聊聊');
  story2.choose('回到街口');
  story2.choose('去站前长椅');
  story2.choose('把花束交给长椅乘客');
  story2.goToNode('hub');
  const editedHubAfterTalk = story2.view().choices.map((c) => c.text);
  const defaultDeliverChoice = defaultBench.choiceLog.find((c) => c.picked.includes('交给长椅乘客'));
  const editedDeliverChoice = defaultBenchEdited.choiceLog.find((c) => c.picked.includes('交给长椅乘客'));
  const editedCondLine = editedCompiled.nodes.find((n) => n.id === 'hub').statements.find((s) => s.kind === 'choice' && s.text === '查看结局');
  report.editTest = {
    editSteps: [
      '编辑 lab/story/content/flowers.story（此处为副本 .scratch/story-edit/flowers.story）',
      '运行 node lab/story/tools/preflight.mjs [file] 检查',
      '运行 node lab/story/tools/build.mjs --source <file> --out-dir <dir> 重新生成离线网页与 story.json',
    ],
    editMs: Number(editMs.toFixed(3)),
    buildMs: Number(buildMs.toFixed(1)),
    newLine,
    newCondition: editedCondLine.conditionText,
    editedPreflightOk: editedPre.ok,
    defaultHtmlBytes: Buffer.byteLength(defaultHtml),
    editedHtmlBytes: Buffer.byteLength(editedHtml),
    extraBundleBytes: Buffer.byteLength(editedHtml) - Buffer.byteLength(defaultHtml),
    defaultJsonBytes,
    editedJsonBytes,
    htmlContainsEditedLine: editedHtml.includes(newLine),
    htmlContainsConditionIdentifier: editedHtml.includes('knows_bench'),
    editedStoryJsonHasNewCondition: JSON.stringify(editedJson).includes('knows_bench'),
    previewVsWeb: {
      defaultBenchLetterHasOldLine: defaultBench.transcript.some((t) => t.includes('很久以前收到的信')),
      editedBenchLetterHasNewLine: defaultBenchEdited.transcript.some((t) => t.includes('旧信件里的春天')),
      editedBenchState: defaultBenchEdited.state,
      editedBenchEnding: defaultBenchEdited.endingNode,
      hubChoicesAfterDeliverDefault: editHubDefault.hubChoicesAfterDeliver,
      hubChoicesAfterDeliverEdited: editHubEdited.hubChoicesAfterDeliver,
      hubChoicesAfterTalkAndDeliverEdited: editedHubAfterTalk,
      deliverChoiceLineDefault: defaultDeliverChoice?.line,
      deliverChoiceLineEdited: editedDeliverChoice?.line,
      sameRuntimeAsWebBundle: true,
      browserDomExecuted: false,
    },
  };
  assert.ok(editedHtml.includes(newLine), '重建后的离线网页应包含新台词');
  assert.ok(JSON.stringify(editedJson).includes('knows_bench'), '重建后的 story.json 应包含新条件');
  assert.ok(!editHubDefault.hubChoicesAfterDeliver.includes('查看结局') === false);
  assert.ok(editHubDefault.hubChoicesAfterDeliver.includes('查看结局'));
  assert.ok(!editHubEdited.hubChoicesAfterDeliver.includes('查看结局'));
  assert.ok(editedHubAfterTalk.includes('查看结局'));
  assert.ok(defaultBenchEdited.transcript.some((t) => t.includes('旧信件里的春天')));
  assert.equal(defaultBenchEdited.endingNode, 'ending-delivered');
  assert.equal(defaultBenchEdited.state.delivered, true);
}

// 6) 默认构建产物记录
const defaultStoryHtml = await readFile(join(STORY, 'dist', 'branches.html'), 'utf8');
const defaultSaveHtml = await readFile(join(STORY, 'dist', 'save.html'), 'utf8');
report.buildArtifacts = {
  branchesHtmlBytes: Buffer.byteLength(defaultStoryHtml),
  saveHtmlBytes: Buffer.byteLength(defaultSaveHtml),
  storyJsonBytes: (await readFile(join(STORY, 'dist', 'story.json'))).length,
  branchesHasEditedContent: defaultStoryHtml.includes('很久以前收到的信'),
};

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      content: {
        nodes: report.content.nodes,
        preflight: report.content.preflight,
        knowledgeVariables: report.content.knowledgeVariables,
        inkUsed: false,
        inkNote: report.content.inkNote,
      },
      branches: Object.fromEntries(
        Object.entries(report.branches).filter(([k]) => k === 'bench' || k === 'platform' || k === 'lettersDiffer').map(([k, v]) => [
          k,
          k === 'lettersDiffer' ? v : { recipient: v.recipient, letters: v.letters, pickupCount: v.pickupCount, deliveryCount: v.deliveryCount, endingNode: v.endingNode, choiceCount: v.choices.length },
        ])
      ),
      orders: report.orders,
      returnHideRepeat: report.returnHideRepeat,
      mutations: report.mutations,
      editTest: report.editTest,
      buildArtifacts: report.buildArtifacts,
      browserNote: report.browserNote,
    },
    null,
    2
  )
);
