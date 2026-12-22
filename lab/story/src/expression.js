/**
 * 条件表达式解析（浏览器与编译器共用，不含 Node 专用依赖）。
 */
export function parseExpression(expr) {
  const tokens = [];
  let i = 0;
  const s = expr.trim();
  while (i < s.length) {
    if (/\s/.test(s[i])) {
      i++;
      continue;
    }
    if (s.startsWith('==', i) || s.startsWith('!=', i) || s.startsWith('&&', i) || s.startsWith('||', i)) {
      tokens.push({ type: 'op', value: s.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if (s[i] === '!') {
      tokens.push({ type: 'op', value: '!' });
      i++;
      continue;
    }
    if (s[i] === '(' || s[i] === ')') {
      tokens.push({ type: s[i] === '(' ? 'lparen' : 'rparen', value: s[i] });
      i++;
      continue;
    }
    if (s[i] === '"' || s[i] === "'") {
      const q = s[i++];
      let val = '';
      while (i < s.length && s[i] !== q) {
        if (s[i] === '\\' && i + 1 < s.length) {
          val += s[++i];
          i++;
        } else val += s[i++];
      }
      if (s[i] !== q) throw new Error('字符串未闭合');
      i++;
      tokens.push({ type: 'string', value: val });
      continue;
    }
    const m = /^(state\.[a-zA-Z_]+|[a-zA-Z_][a-zA-Z0-9_]*|-?\d+(?:\.\d+)?)/.exec(s.slice(i));
    if (!m) throw new Error('无法识别的条件字符: ' + s.slice(i, i + 12));
    const raw = m[0];
    i += raw.length;
    if (raw === 'true' || raw === 'false') tokens.push({ type: 'bool', value: raw === 'true' });
    else if (/^-?\d/.test(raw)) tokens.push({ type: 'number', value: Number(raw) });
    else tokens.push({ type: 'ident', value: raw });
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  function parseOr() {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek().value === '||') {
      take();
      left = { type: 'or', left, right: parseAnd() };
    }
    return left;
  }
  function parseAnd() {
    let left = parseUnary();
    while (peek()?.type === 'op' && peek().value === '&&') {
      take();
      left = { type: 'and', left, right: parseUnary() };
    }
    return left;
  }
  function parseUnary() {
    if (peek()?.type === 'op' && peek().value === '!') {
      take();
      return { type: 'not', expr: parseUnary() };
    }
    if (peek()?.type === 'lparen') {
      take();
      const e = parseOr();
      if (peek()?.type !== 'rparen') throw new Error('缺少右括号');
      take();
      return e;
    }
    return parseComparison();
  }
  function parseComparison() {
    const left = parsePrimary();
    const op = peek();
    if (op?.type === 'op' && (op.value === '==' || op.value === '!=')) {
      take();
      const right = parsePrimary();
      return { type: 'compare', op: op.value, left, right };
    }
    return left;
  }
  function parsePrimary() {
    const t = take();
    if (!t) throw new Error('条件表达式不完整');
    if (['string', 'number', 'bool', 'ident'].includes(t.type)) return { type: 'literal', value: t.value, kind: t.type };
    throw new Error('条件表达式此处不应出现 ' + t.value);
  }
  if (!tokens.length) throw new Error('条件为空');
  const ast = parseOr();
  if (pos !== tokens.length) throw new Error('条件尾部多余内容: ' + tokens[pos].value);
  return ast;
}

export function collectIdentifiers(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.type === 'literal' && ast.kind === 'ident') out.add(ast.value);
  if (ast.left) collectIdentifiers(ast.left, out);
  if (ast.right) collectIdentifiers(ast.right, out);
  if (ast.expr) collectIdentifiers(ast.expr, out);
  return out;
}
