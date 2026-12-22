/**
 * 迷你分支剧本编译器与静态检查（#57）。
 * 不依赖 Ink/inklecate（离线环境未安装/未下载）；语法类似 Ink 的节点 + 条件选择，
 * 编译输出 JSON 供离线网页与 Node 预览共用。
 */
import { readFile } from 'node:fs/promises';
import { parseExpression, collectIdentifiers } from '../src/expression.js';
export { parseExpression, collectIdentifiers };

const STATE_IDENTIFIERS = new Set([
  'state.phase',
  'state.recipient',
  'state.delivered',
  'state.accepted',
]);
const VALID_EFFECTS = new Set(['pickup', 'deliver', 'select']);

export function compileSource(source, filename = 'story.story') {
  const rawLines = source.replace(/\r\n?/g, '\n').split('\n');
  const nodes = [];
  const nodeById = new Map();
  let current = null;
  let nextId = 1;
  const errors = [];
  const effectTargets = { set: new Set() };
  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNo = idx + 1;
    const raw = rawLines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const header = /^===\s*([A-Za-z0-9_-]+)\s*===$/.exec(trimmed);
    if (header) {
      const id = header[1];
      if (nodeById.has(id)) {
        errors.push({ code: 'DUPLICATE_NODE', node: id, line: lineNo, message: '节点 ID 重复: ' + id, lineText: raw });
        current = nodeById.get(id);
        continue;
      }
      current = { id, line: lineNo, statements: [] };
      nodes.push(current);
      nodeById.set(id, current);
      continue;
    }
    if (!current) {
      errors.push({ code: 'STATEMENT_OUTSIDE_NODE', node: null, line: lineNo, message: '语句不在任何节点内', lineText: raw });
      continue;
    }
    let m;
    if ((m = /^->\s*(END|[A-Za-z0-9_-]+)$/.exec(trimmed))) {
      current.statements.push({
        kind: m[1] === 'END' ? 'end' : 'jump',
        id: 's' + nextId++,
        target: m[1] === 'END' ? null : m[1],
        line: lineNo,
        lineText: raw,
      });
    } else if ((m = /^\?\s*(.+?)\s*->\s*(END|[A-Za-z0-9_-]+)$/.exec(trimmed))) {
      current.statements.push({
        kind: 'conditionalJumps',
        id: 's' + nextId++,
        conditionText: m[1].trim(),
        target: m[2] === 'END' ? null : m[2],
        line: lineNo,
        lineText: raw,
      });
    } else if ((m = /^\*\s*\[(.*?)\]\s*->\s*(END|[A-Za-z0-9_-]+)(?:\s+if\s+(.+))?$/.exec(trimmed))) {
      current.statements.push({
        kind: 'choice',
        id: 's' + nextId++,
        text: m[1],
        target: m[2] === 'END' ? null : m[2],
        conditionText: m[3] ? m[3].trim() : null,
        line: lineNo,
        lineText: raw,
      });
    } else if ((m = /^~\s*(.+)$/.exec(trimmed))) {
      const body = m[1].trim();
      let effect;
      if ((m = /^task\.(pickup|deliver|select)(?:\(\s*["']([A-Za-z0-9_-]+)["']\s*\))?$/.exec(body))) {
        effect = { type: m[1], recipient: m[2] || null };
        if (effect.type !== 'pickup' && !effect.recipient) {
          errors.push({ code: 'INVALID_EFFECT', node: current.id, line: lineNo, message: '交付/选定效果需要收花人 ID: ' + body, lineText: raw });
        }
      } else if ((m = /^set\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*=\s*(true|false))?$/.exec(body))) {
        effect = { type: 'set', name: m[1], value: m[2] === undefined ? true : m[2] === 'true' };
        effectTargets.set.add(m[1]);
      } else {
        errors.push({ code: 'INVALID_EFFECT', node: current.id, line: lineNo, message: '无法解析效果语句: ' + body, lineText: raw });
      }
      if (effect) current.statements.push({ kind: 'effect', id: 's' + nextId++, effect, line: lineNo, lineText: raw });
    } else {
      current.statements.push({ kind: 'text', id: 's' + nextId++, text: trimmed, line: lineNo, lineText: raw });
    }
  }
  if (!nodeById.has('start')) {
    errors.push({ code: 'START_MISSING', node: 'start', line: 1, message: '缺少 start 节点', lineText: '' });
  }
  // 条件语法预检查
  for (const node of nodes) {
    for (const st of node.statements) {
      if (st.conditionText) {
        try {
          const ast = parseExpression(st.conditionText);
          const idents = collectIdentifiers(ast);
          for (const ident of idents) {
            if (ident.startsWith('state.')) {
              if (!STATE_IDENTIFIERS.has(ident)) {
                errors.push({ code: 'INVALID_CONDITION', node: node.id, line: st.line, message: '未知任务状态字段: ' + ident, lineText: st.lineText });
              }
            } else if (!effectTargets.set.has(ident)) {
              // 允许访问其他节点设置过的知识变量（第二遍再检查）
            }
          }
          st.conditionAst = ast;
        } catch (err) {
          errors.push({ code: 'INVALID_CONDITION', node: node.id, line: st.line, message: '条件语法错误: ' + err.message, lineText: st.lineText });
        }
      }
    }
  }
  // 知识变量是否在某处被设置（允许在任何节点）；未设置标识为错误，避免拼写错误
  for (const node of nodes) {
    for (const st of node.statements) {
      if (st.conditionAst) {
        for (const ident of collectIdentifiers(st.conditionAst)) {
          if (!ident.startsWith('state.') && !effectTargets.set.has(ident)) {
            errors.push({ code: 'INVALID_CONDITION', node: node.id, line: st.line, message: '未定义的剧情变量: ' + ident, lineText: st.lineText });
          }
        }
      }
    }
  }
  return {
    schema: 'kanata.story-compiled/1',
    compiler: 'kanata-mini-compiler/1',
    filename,
    start: 'start',
    nodes: nodes.map((n) => ({
      id: n.id,
      line: n.line,
      statements: n.statements.map((s) => {
        const { conditionAst, ...rest } = s;
        return rest;
      }),
    })),
    nodeLines: Object.fromEntries(nodes.map((n) => [n.id, n.line])),
    variables: [...effectTargets.set].sort(),
    parseErrors: errors,
  };
}

/** 对编译结果做静态检查：缺失跳转、死路、不可达节点与条件问题。 */
export function preflight(compiled) {
  const errors = [...(compiled.parseErrors || [])];
  const nodeById = new Map(compiled.nodes.map((n) => [n.id, n]));
  if (!nodeById.has(compiled.start || 'start')) {
    errors.push({ code: 'START_MISSING', node: compiled.start || 'start', line: 1, message: '缺少 start 节点', lineText: '' });
  }
  const add = (code, node, st, message, lineText) => {
    errors.push({ code, node, line: st?.line ?? nodeById.get(node)?.line ?? 1, message, lineText: st?.lineText ?? '' });
  };
  // 目标存在性与死路
  for (const node of compiled.nodes) {
    const statements = node.statements || [];
    if (!statements.length) {
      add('DEAD_END', node.id, null, '节点为空，没有台词、选择或跳转', '');
      continue;
    }
    for (const st of statements) {
      if ((st.kind === 'jump' || st.kind === 'choice' || st.kind === 'conditionalJumps') && st.target && !nodeById.has(st.target)) {
        add('MISSING_JUMP', node.id, st, '跳转目标不存在: ' + st.target, st.lineText);
      }
    }
    const last = statements[statements.length - 1];
    const terminates = last.kind === 'jump' || last.kind === 'end' || last.kind === 'choice';
    if (!terminates) add('DEAD_END', node.id, last, '节点末尾没有跳转、选择或 END，流程会中断', last.lineText);
    // 选择的条件重复且目标相同可提示；同时完全没有无条件可用选项时提示
    const choices = statements.filter((s) => s.kind === 'choice');
    if (choices.length) {
      const texts = new Map();
      for (const c of choices) {
        const key = (c.conditionText || '') + '->' + c.target;
        if (texts.has(key)) add('DUPLICATE_CHOICE', node.id, c, '重复的选择条件与目标: ' + key, c.lineText);
        texts.set(key, true);
      }
    }
  }
  // 可达性（按所有跳转/选择目标，不依赖运行时条件）
  const reachable = new Set();
  const queue = [compiled.start || 'start'];
  while (queue.length) {
    const id = queue.shift();
    if (!id || reachable.has(id) || !nodeById.has(id)) continue;
    reachable.add(id);
    const node = nodeById.get(id);
    for (const st of node.statements || []) {
      if ((st.kind === 'jump' || st.kind === 'choice' || st.kind === 'conditionalJumps') && st.target && !reachable.has(st.target)) queue.push(st.target);
    }
  }
  for (const node of compiled.nodes) {
    if (!reachable.has(node.id)) {
      errors.push({ code: 'UNREACHABLE_NODE', node: node.id, line: node.line, message: '节点不可达: ' + node.id, lineText: `=== ${node.id} ===` });
    }
  }
  // 去重并排序
  const seen = new Set();
  const unique = errors.filter((e) => {
    const k = [e.code, e.node, e.line, e.message].join('|');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  unique.sort((a, b) => a.line - b.line || String(a.code).localeCompare(String(b.code)));
  return {
    ok: unique.length === 0,
    errors: unique,
    nodes: compiled.nodes.length,
    reachableNodes: reachable.size,
    unreachableNodes: compiled.nodes.filter((n) => !reachable.has(n.id)).map((n) => n.id),
  };
}

export async function compileFile(file) {
  const source = await readFile(file, 'utf8');
  return compileSource(source, file);
}
