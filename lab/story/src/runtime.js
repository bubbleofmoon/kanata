/**
 * 剧情运行时（#57）：只读取 TaskStore 状态，并通过 intent 请求变更。
 * 与离线网页/Node 预演共用同一实现，不另建任务进度变量。
 */
import { parseExpression } from './expression.js';

const conditionCache = new Map();
function getAst(conditionText) {
  if (!conditionCache.has(conditionText)) conditionCache.set(conditionText, parseExpression(conditionText));
  return conditionCache.get(conditionText);
}
export function evalCondition(conditionText, ctx) {
  if (!conditionText) return true;
  const ast = typeof conditionText === 'string' ? getAst(conditionText) : conditionText;
  return Boolean(evalAst(ast, ctx));
}
function evalAst(ast, ctx) {
  if (!ast) return true;
  if (ast.type === 'literal') {
    if (ast.kind === 'ident') {
      if (ast.value.startsWith('state.')) {
        const key = ast.value.slice(6);
        return ctx.state[key];
      }
      return ctx.vars[ast.value] ?? false;
    }
    return ast.value;
  }
  if (ast.type === 'not') return !evalAst(ast.expr, ctx);
  if (ast.type === 'and') return evalAst(ast.left, ctx) && evalAst(ast.right, ctx);
  if (ast.type === 'or') return evalAst(ast.left, ctx) || evalAst(ast.right, ctx);
  if (ast.type === 'compare') {
    const l = evalAst(ast.left, ctx);
    const r = evalAst(ast.right, ctx);
    return ast.op === '==' ? l === r : l !== r;
  }
  throw new Error('未知条件 AST: ' + ast.type);
}

export function createStory(compiled, taskStore, opts = {}) {
  const nodeById = new Map((compiled.nodes || []).map((n) => [n.id, n]));
  const startId = compiled.start || 'start';
  let vars = {};
  let nodeId = startId;
  let statementIndex = 0;
  let transcript = [];
  let pendingChoices = [];
  let finished = false;
  let ended = false;
  let hidden = false;
  let history = [];
  let steps = 0;
  let lastIntentResults = [];
  let lastError = null;
  const events = [];

  function ctx() {
    return { state: taskStore.getState(), vars };
  }
  function pushHistory() {
    history.push({
      nodeId,
      statementIndex,
      vars: { ...vars },
      transcriptLength: transcript.length,
    });
    if (history.length > 64) history.shift();
  }
  function checkNode() {
    const node = nodeById.get(nodeId);
    if (!node) throw new Error('节点不存在: ' + nodeId);
    return node;
  }
  function presentChoices(node, startIndex) {
    const choices = [];
    let idx = startIndex;
    while (idx < node.statements.length && node.statements[idx].kind === 'choice') {
      const st = node.statements[idx];
      if (evalCondition(st.conditionText, ctx())) {
        choices.push({
          text: st.text,
          target: st.target,
          line: st.line,
          statementLine: st.lineText,
          index: choices.length,
        });
      }
      idx++;
    }
    if (!choices.length) {
      lastError = { code: 'NO_AVAILABLE_CHOICE', node: nodeId, message: '当前条件下没有可用选项' };
      ended = true;
      finished = true;
      pendingChoices = [];
      return;
    }
    pendingChoices = choices;
    statementIndex = idx;
  }
  function jumpTo(target) {
    if (target === null || target === undefined) {
      finished = true;
      ended = true;
      pendingChoices = [];
      return;
    }
    if (!nodeById.has(target)) throw new Error('跳转目标不存在: ' + target);
    pushHistory();
    nodeId = target;
    statementIndex = 0;
    pendingChoices = [];
  }
  function advance() {
    lastError = null;
    let guard = 0;
    while (!pendingChoices.length && !ended && !finished) {
      if (++guard > 2000) throw new Error('剧情推进超过保护上限，可能循环');
      const node = checkNode();
      if (statementIndex >= node.statements.length) {
        lastError = { code: 'DEAD_END', node: nodeId, message: '节点执行到结尾却没有跳转或选择' };
        ended = true;
        finished = true;
        break;
      }
      const st = node.statements[statementIndex++];
      steps++;
      if (st.kind === 'text') {
        transcript.push({ type: 'text', id: st.id, node: nodeId, line: st.line, text: st.text });
      } else if (st.kind === 'effect') {
        if (st.effect.type === 'set') {
          vars[st.effect.name] = st.effect.value;
          events.push({ type: 'set', name: st.effect.name, value: st.effect.value, node: nodeId, line: st.line });
        } else {
          const intent = { type: st.effect.type, recipient: st.effect.recipient };
          const changed = taskStore.applyIntent(intent);
          lastIntentResults.push({ ...intent, changed, node: nodeId, line: st.line });
          events.push({ type: 'intent', ...intent, changed, node: nodeId, line: st.line });
        }
      } else if (st.kind === 'jump') {
        jumpTo(st.target);
      } else if (st.kind === 'conditionalJumps') {
        if (evalCondition(st.conditionText, ctx())) jumpTo(st.target);
      } else if (st.kind === 'choice') {
        // 回退到当前 choice 语句，交由 presentChoices 统一收集连续选项
        statementIndex--;
        presentChoices(node, statementIndex);
      }
    }
    return view();
  }
  function view() {
    return {
      nodeId,
      statementIndex,
      transcript: transcript.map((t) => ({ ...t })),
      choices: pendingChoices.map((c) => ({ ...c })),
      ended,
      finished,
      hidden,
      vars: { ...vars },
      state: taskStore.getState(),
      awaitingChoice: pendingChoices.length > 0,
      error: lastError,
      steps,
      historyDepth: history.length,
    };
  }
  const story = {
    view,
    start() {
      transcript = [];
      vars = {};
      nodeId = startId;
      statementIndex = 0;
      pendingChoices = [];
      finished = false;
      ended = false;
      hidden = false;
      history = [];
      return advance();
    },
    advance,
    restartConversation() {
      transcript = [];
      nodeId = startId;
      statementIndex = 0;
      pendingChoices = [];
      finished = false;
      ended = false;
      hidden = false;
      history = [];
      return advance();
    },
    goToNode(id) {
      if (!nodeById.has(id)) throw new Error('节点不存在: ' + id);
      if (nodeId !== id) pushHistory();
      nodeId = id;
      statementIndex = 0;
      pendingChoices = [];
      finished = false;
      ended = false;
      return advance();
    },
    choose(indexOrText) {
      if (!pendingChoices.length) throw new Error('当前没有待选选项');
      let choice;
      if (typeof indexOrText === 'number') choice = pendingChoices[indexOrText];
      else {
        choice = pendingChoices.find((c) => c.text === indexOrText) || pendingChoices.find((c) => c.text.includes(indexOrText));
      }
      if (!choice) throw new Error('选项不存在: ' + indexOrText);
      const saved = { nodeId, statementIndex, vars: { ...vars }, transcriptLength: transcript.length };
      // choice 已在决策点；跳到目标节点
      if (choice.target === null) {
        pendingChoices = [];
        ended = true;
        finished = true;
        return view();
      }
      if (!nodeById.has(choice.target)) throw new Error('跳转目标不存在: ' + choice.target);
      pushHistory();
      nodeId = choice.target;
      statementIndex = 0;
      pendingChoices = [];
      void saved;
      return advance();
    },
    back() {
      // 返回上一个节点入口；只回退对话位置，不回滚任务状态，重复触发效果由 TaskStore 幂等吸收
      if (!history.length) return { ok: false, view: view() };
      const snap = history.pop();
      nodeId = snap.nodeId;
      statementIndex = 0;
      vars = { ...snap.vars };
      transcript = transcript.slice(0, snap.transcriptLength);
      pendingChoices = [];
      finished = false;
      ended = false;
      return { ok: true, view: advance() };
    },
    hide() {
      hidden = true;
      return view();
    },
    show() {
      hidden = false;
      return view();
    },
    events() {
      return events.map((e) => ({ ...e }));
    },
    intentResults() {
      return lastIntentResults.map((e) => ({ ...e }));
    },
    taskStore,
  };
  return story;
}
