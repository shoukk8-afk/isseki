// 教育用 Verilog サブセットのシミュレータ。
// 対応: module / input / output / wire / reg / メモリ配列 / assign / always @(*) / always @(posedge clk) /
//       if / case / begin-end / = と <= / モジュールの呼び出し / localparam。値は 0 と 1 のみ（x と z は扱わない）。
(function (root) {
'use strict';
class VlogError extends Error { constructor(m, line) { super(m); this.line = line; } }
const B = BigInt, mask = w => (1n << B(w)) - 1n;

function lex(src) {
  const out = []; let i = 0, line = 1;
  const re = /(\s+)|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|((?:\d+)?'[sS]?[bodhBODH]\s*[0-9a-fA-FxXzZ_?]+)|(\d[\d_]*)|(\$?[A-Za-z_][\w$]*)|(<<<|>>>|===|!==|<<|>>|<=|>=|==|!=|&&|\|\||~&|~\||~\^|[-+*\/%&|^~!<>=?:;,.()\[\]{}@#])|("(?:[^"\\]|\\.)*")/y;
  while (i < src.length) {
    re.lastIndex = i; const m = re.exec(src);
    if (!m) throw new VlogError(`読めない文字です: ${src[i]}`, line);
    if (m[3]) {
      const q = /^(\d+)?'([sS])?([bodhBODH])\s*(.*)$/.exec(m[3]), dig = q[4].replace(/_/g, '');
      if (/[xXzZ?]/.test(dig)) throw new VlogError('x と z の値はこのシミュレータでは使えません', line);
      const base = { b: 2, o: 8, d: 10, h: 16 }[q[3].toLowerCase()]; let v = 0n;
      for (const c of dig) { const d = parseInt(c, base); if (Number.isNaN(d)) throw new VlogError(`${m[3]} は正しい数ではありません`, line); v = v * B(base) + B(d); }
      const w = q[1] ? +q[1] : 32; out.push({ t: 'num', v: v & mask(w), w, sized: !!q[1], s: !!q[2], line });
    } else if (m[4]) out.push({ t: 'num', v: B(m[4].replace(/_/g, '')), w: 32, s: true, line });
    else if (m[5]) out.push({ t: 'id', v: m[5], line });
    else if (m[6]) out.push({ t: 'op', v: m[6], line });
    else if (m[7]) out.push({ t: 'str', v: m[7], line });
    line += (m[0].match(/\n/g) || []).length; i = re.lastIndex;
  }
  out.push({ t: 'eof', v: 'ファイルの終わり', line }); return out;
}
const PREC = [['||'], ['&&'], ['|', '~|'], ['^', '~^'], ['&', '~&'], ['==', '!=', '===', '!=='], ['<', '<=', '>', '>='], ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%']];

function parse(src) {
  const T = lex(src); let p = 0;
  const pk = () => T[p], is = v => T[p].v === v && T[p].t !== 'num' && T[p].t !== 'str';
  const err = (m) => { throw new VlogError(m, T[p].line); };
  const eat = v => is(v) ? (p++, true) : false;
  const need = v => { if (!eat(v)) err(`「${v}」が必要ですが「${pk().v}」があります`); };
  const id = () => { if (pk().t !== 'id') err(`名前が必要ですが「${pk().v}」があります`); return T[p++].v; };
  function expr() { const c = bin(0); if (eat('?')) { const a = expr(); need(':'); const b = expr(); return { k: '?', c, a, b, line: c.line }; } return c; }
  function bin(l) { if (l === PREC.length) return un(); let a = bin(l + 1); while (pk().t === 'op' && PREC[l].includes(pk().v)) { const o = T[p++]; a = { k: 'bin', op: o.v, a, b: bin(l + 1), line: o.line }; } return a; }
  function un() { const o = pk(); if (o.t === 'op' && ['~', '!', '-', '+', '&', '|', '^', '~&', '~|', '~^'].includes(o.v)) { p++; return { k: 'un', op: o.v, a: un(), line: o.line }; } return prim(); }
  function prim() {
    const t = pk();
    if (t.t === 'num') { p++; return { k: 'num', v: t.v, w: t.w, s: t.s, line: t.line }; }
    if (eat('(')) { const e = expr(); need(')'); return e; }
    if (eat('{')) {
      const f = expr();
      if (is('{')) { p++; const xs = [expr()]; while (eat(',')) xs.push(expr()); need('}'); need('}'); return { k: 'rep', n: f, a: { k: 'cat', xs, line: t.line }, line: t.line }; }
      const xs = [f]; while (eat(',')) xs.push(expr()); need('}'); return { k: 'cat', xs, line: t.line };
    }
    if (t.t === 'id') {
      p++;
      if (t.v[0] === '$') { if (t.v !== '$signed' && t.v !== '$unsigned') err(`${t.v} には対応していません`); need('('); const a = expr(); need(')'); return { k: t.v, a, line: t.line }; }
      return sel({ k: 'id', n: t.v, line: t.line });
    }
    err(`式が必要ですが「${t.v}」があります`);
  }
  function sel(e) { while (eat('[')) { const a = expr(); if (eat(':')) { const b = expr(); need(']'); e = { k: 'range', a: e, hi: a, lo: b, line: e.line }; } else { need(']'); e = { k: 'idx', a: e, i: a, line: e.line }; } } return e; }
  function lval() { const t = pk(); if (eat('{')) { const xs = [lval()]; while (eat(',')) xs.push(lval()); need('}'); return { k: 'cat', xs, line: t.line }; } return sel({ k: 'id', n: id(), line: t.line }); }
  function stmt() {
    const t = pk();
    if (eat(';')) return { k: 'nop' };
    if (eat('begin')) { if (eat(':')) id(); const b = []; while (!eat('end')) { if (pk().t === 'eof') err('begin に対応する end がありません'); b.push(stmt()); } return { k: 'blk', b }; }
    if (eat('if')) { need('('); const c = expr(); need(')'); const a = stmt(), b = eat('else') ? stmt() : null; return { k: 'if', c, a, b }; }
    if (is('case') || is('casez')) {
      if (is('casez')) err('casez には対応していません。case を使ってください'); p++;
      need('('); const c = expr(); need(')'); const items = [];
      while (!eat('endcase')) {
        if (pk().t === 'eof') err('case に対応する endcase がありません');
        if (eat('default')) { eat(':'); items.push({ d: true, s: stmt() }); } else { const xs = [expr()]; while (eat(',')) xs.push(expr()); need(':'); items.push({ xs, s: stmt() }); }
      }
      return { k: 'case', c, items };
    }
    if (is('for')) err('for には対応していません');
    if (t.t === 'id' && t.v[0] === '$') err(`${t.v} には対応していません`);
    const l = lval(), nb = is('<='); if (!nb && !is('=')) err('「=」か「<=」が必要です'); p++;
    const r = expr(); need(';'); return { k: nb ? 'nb' : 'ba', l, r, line: t.line };
  }
  const range = () => { if (!eat('[')) return null; const h = expr(); need(':'); const l = expr(); need(']'); return [h, l]; };
  const mods = {}; let first = null, last = null;
  while (pk().t !== 'eof') {
    need('module'); const m = { name: id(), ports: [], items: [], line: pk().line };
    if (eat('#')) err('パラメータ付きモジュールには対応していません');
    if (eat('(')) {
      let dir = null, r = null, reg = false, sg = false;
      while (!eat(')')) {
        if (is('input') || is('output')) { dir = T[p++].v; reg = false; sg = false; if (eat('reg')) reg = true; else eat('wire') || eat('logic'); if (eat('signed')) sg = true; r = range(); }
        else if (!dir) err('ポートは input か output で始めてください');
        const line = pk().line; m.ports.push({ dir, name: id(), r, reg, s: sg, line });
        if (!eat(',') && !is(')')) err('ポートの間には「,」が必要です');
      }
    }
    need(';');
    while (!eat('endmodule')) {
      const t = pk();
      if (t.t === 'eof') err(`module ${m.name} に対応する endmodule がありません`);
      if (is('wire') || is('reg') || is('logic') || is('integer')) {
        const kind = T[p++].v, s = eat('signed'), r = range();
        do { const line = pk().line, n = id(), arr = range(); m.items.push({ k: 'decl', kind, n, r, arr, s, line }); if (eat('=')) m.items.push({ k: kind === 'wire' ? 'assign' : 'init', l: { k: 'id', n, line }, r: expr(), line }); } while (eat(','));
        need(';');
      } else if (eat('localparam') || eat('parameter')) { range(); do { const n = id(); need('='); m.items.push({ k: 'param', n, v: expr(), line: t.line }); } while (eat(',')); need(';'); }
      else if (eat('assign')) { do { const l = lval(); need('='); m.items.push({ k: 'assign', l, r: expr(), line: t.line }); } while (eat(',')); need(';'); }
      else if (eat('always')) {
        need('@'); let ev = null;
        if (eat('*')) ev = null; else { need('('); if (eat('*')) ev = null; else { ev = []; do { if (is('posedge') || is('negedge')) ev.push([T[p++].v, id()]); else { id(); ev = ev.length ? ev : []; } } while (eat('or') || eat(',')); if (!ev.length) ev = null; } need(')'); }
        m.items.push({ k: 'always', ev, s: stmt(), line: t.line });
      } else if (eat('initial')) m.items.push({ k: 'initial', s: stmt(), line: t.line });
      else if (t.t === 'id') {
        const mod = id(), name = id(); need('('); const con = [];
        while (!eat(')')) { if (eat('.')) { const pn = id(); need('('); const e = is(')') ? null : expr(); need(')'); con.push([pn, e]); } else con.push([null, expr()]); eat(','); }
        need(';'); m.items.push({ k: 'inst', mod, name, con, line: t.line });
      } else err(`モジュールの中に「${t.v}」は書けません`);
    }
    mods[m.name] = m; first ??= m.name; last = m.name;
  }
  if (!last) throw new VlogError('module がありません', 1);
  return { mods, top: last };
}

function compile(src, topName) {
  const { mods, top } = parse(src), sigs = new Map(), comb = [], seq = [], inits = [];
  const tn = topName ?? top; if (!mods[tn]) throw new VlogError(`module ${tn} がありません`, 1);
  function elab(m, pre, depth) {
    if (depth > 20) throw new VlogError('モジュールの呼び出しが深すぎます', m.line);
    const env = new Map(), con = e => { const v = ev(e, env, 32); return Number(v); };
    const wid = r => r ? Math.abs(con(r[0]) - con(r[1])) + 1 : 1;
    const add = (n, r, arr, s, line, reg, dir) => {
      const old = env.get(n);
      if (old) { if (old.dir && !dir) { if (reg) old.reg = true; return; } throw new VlogError(`${n} が2回宣言されています`, line); }
      const w = wid(r), a = arr ? wid(arr) : 0;
      const g = { n: pre + n, w, lsb: r ? con(r[1]) : 0, s, reg, dir, v: a ? new Array(a).fill(0n) : 0n, arr: a, line, drv: 0 }; env.set(n, g); sigs.set(g.n, g);
    };
    for (const p of m.ports) add(p.name, p.r, null, p.s, p.line, p.reg, p.dir);
    for (const it of m.items) { if (it.k === 'param') env.set(it.n, { c: ev(it.v, env, 32), w: it.v.k === 'num' && it.v.w || 32, s: false }); if (it.k === 'decl') add(it.n, it.r, it.arr, it.s || it.kind === 'integer', it.line, it.kind !== 'wire'); }
    const chkL = (l, proc, line) => { if (l.k === 'cat') return l.xs.forEach(x => chkL(x, proc, line)); let e = l; while (e.k !== 'id') e = e.a; const g = look(env, e.n, e.line); if (g.c !== undefined) throw new VlogError(`${e.n} は定数です`, line); if (g.dir === 'input') throw new VlogError(`入力ポート ${e.n} には代入できません`, line); if (proc && !g.reg) throw new VlogError(`always の中で代入する ${e.n} は reg で宣言してください`, line); if (!proc && g.reg) throw new VlogError(`assign で駆動する ${e.n} は wire で宣言してください（reg は always の中で使います）`, line); };
    const chkE = e => { if (!e || typeof e !== 'object') return; if (e.k === 'id') look(env, e.n, e.line); for (const f of ['a', 'b', 'c', 'i', 'hi', 'lo', 'n']) if (e[f] && typeof e[f] === 'object') chkE(e[f]); if (e.xs) e.xs.forEach(chkE); };
    const chkS = s => { if (!s) return; if (s.k === 'blk') s.b.forEach(chkS); else if (s.k === 'if') { chkE(s.c); chkS(s.a); chkS(s.b); } else if (s.k === 'case') { chkE(s.c); s.items.forEach(i => { (i.xs || []).forEach(chkE); chkS(i.s); }); } else if (s.k === 'nb' || s.k === 'ba') { chkL(s.l, true, s.line); chkE(s.r); } };
    for (const it of m.items) {
      if (it.k === 'assign') { chkL(it.l, false, it.line); chkE(it.r); comb.push({ run: () => put(it.l, ev(it.r, env, lw(it.l, env)), env), line: it.line }); }
      else if (it.k === 'init') inits.push(() => put(it.l, ev(it.r, env, lw(it.l, env)), env));
      else if (it.k === 'initial') { chkS(it.s); inits.push(() => ex(it.s, env, null)); }
      else if (it.k === 'always') { chkS(it.s); if (it.ev) { it.ev.forEach(([, n]) => look(env, n, it.line)); seq.push({ ev: it.ev.map(([e, n]) => [e, env.get(n)]), s: it.s, env }); } else comb.push({ run: () => ex(it.s, env, null), line: it.line }); }
      else if (it.k === 'inst') {
        const c = mods[it.mod]; if (!c) throw new VlogError(`module ${it.mod} がありません`, it.line);
        const ce = elab(c, pre + it.name + '.', depth + 1);
        it.con.forEach(([n, e], i) => {
          const port = n ? c.ports.find(p => p.name === n) : c.ports[i]; if (!port) throw new VlogError(`${it.mod} に ${n ?? i + 1 + '番目の'} ポートはありません`, it.line); if (!e) return; chkE(e);
          const g = ce.get(port.name), self = { k: 'id', n: port.name, line: it.line };
          if (port.dir === 'input') comb.push({ run: () => { g.v = ev(e, env, g.w) & mask(g.w); }, line: it.line }); else { chkL(e, false, it.line); comb.push({ run: () => put(e, ev(self, ce, lw(e, env)), env), line: it.line }); }
        });
      }
    }
    return env;
  }
  function look(env, n, line) { const g = env.get(n); if (!g) throw new VlogError(`${n} は宣言されていません`, line); return g; }
  const signed = (e, env) => { switch (e.k) { case 'num': return !!e.s; case 'id': return !!look(env, e.n, e.line).s; case '$signed': return true; case 'un': return ['-', '~', '+'].includes(e.op) && signed(e.a, env); case 'bin': return ['+', '-', '*', '/', '%', '&', '|', '^', '~^'].includes(e.op) ? signed(e.a, env) && signed(e.b, env) : ['<<', '>>', '<<<', '>>>'].includes(e.op) && signed(e.a, env); case '?': return signed(e.a, env) && signed(e.b, env); } return false; };
  const width = (e, env) => {
    switch (e.k) {
      case 'num': return e.w; case 'id': return look(env, e.n, e.line).w; case '$signed': case '$unsigned': return width(e.a, env);
      case 'un': return ['-', '~', '+'].includes(e.op) ? width(e.a, env) : 1;
      case 'bin': if (['==', '!=', '===', '!==', '<', '<=', '>', '>=', '&&', '||'].includes(e.op)) return 1; if (['<<', '>>', '<<<', '>>>'].includes(e.op)) return width(e.a, env); return Math.max(width(e.a, env), width(e.b, env));
      case '?': return Math.max(width(e.a, env), width(e.b, env)); case 'cat': return e.xs.reduce((s, x) => s + width(x, env), 0); case 'rep': return Number(ev(e.n, env, 32)) * width(e.a, env);
      case 'idx': { if (e.a.k === 'id') { const g = look(env, e.a.n, e.line); if (g.arr) return g.w; } return 1; }
      case 'range': return Number(ev(e.hi, env, 32) - ev(e.lo, env, 32)) + 1;
    }
  };
  const ext = (v, from, to, s) => s && from < to && (v >> B(from - 1)) & 1n ? (v | (mask(to) ^ mask(from))) : v;
  const toS = (v, w) => (v >> B(w - 1)) & 1n ? v - (1n << B(w)) : v;
  // ctx: 文脈で決まる幅。sg: 符号付き文脈か
  function ev(e, env, ctx = 0, sg = signed(e, env)) {
    const w = Math.max(ctx, width(e, env)), M = mask(w), b1 = x => x ? 1n : 0n;
    switch (e.k) {
      case 'num': return ext(e.v & mask(e.w), e.w, w, sg) & M;
      case 'id': { const g = look(env, e.n, e.line); if (g.c !== undefined) return g.c & M; if (g.arr) throw new VlogError(`メモリ ${e.n} は [番地] を付けて読みます`, e.line); return ext(g.v, g.w, w, sg) & M; }
      case '$signed': case '$unsigned': { const aw = width(e.a, env); return ext(ev(e.a, env), aw, w, sg) & M; }
      case 'un': {
        if (e.op === '~') return ~ev(e.a, env, w, sg) & M; if (e.op === '-') return -ev(e.a, env, w, sg) & M; if (e.op === '+') return ev(e.a, env, w, sg);
        const aw = width(e.a, env), v = ev(e.a, env); let par = 0n; for (let t = v; t; t >>= 1n) par ^= t & 1n;
        return { '!': b1(v === 0n), '&': b1(v === mask(aw)), '|': b1(v !== 0n), '^': par, '~&': b1(v !== mask(aw)), '~|': b1(v === 0n), '~^': par ^ 1n }[e.op];
      }
      case 'bin': {
        const o = e.op;
        if (o === '&&') return b1(ev(e.a, env) && ev(e.b, env)); if (o === '||') return b1(ev(e.a, env) || ev(e.b, env));
        if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(o)) { const cw = Math.max(width(e.a, env), width(e.b, env)), s = signed(e.a, env) && signed(e.b, env); let a = ev(e.a, env, cw, s), b = ev(e.b, env, cw, s); if (s) { a = toS(a, cw); b = toS(b, cw); } return b1({ '==': a === b, '===': a === b, '!=': a !== b, '!==': a !== b, '<': a < b, '<=': a <= b, '>': a > b, '>=': a >= b }[o]); }
        if (['<<', '<<<', '>>', '>>>'].includes(o)) { const a = ev(e.a, env, w, sg), n = ev(e.b, env); if (n > 1024n) return 0n; if (o[0] === '<') return (a << n) & M; return o === '>>>' && sg ? (toS(a, w) >> n) & M : a >> n; }
        const a = ev(e.a, env, w, sg), b = ev(e.b, env, w, sg);
        switch (o) { case '+': return (a + b) & M; case '-': return (a - b) & M; case '*': return (a * b) & M; case '/': return b ? (sg ? toS(a, w) / toS(b, w) : a / b) & M : 0n; case '%': return b ? (sg ? toS(a, w) % toS(b, w) : a % b) & M : 0n; case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case '~&': return ~(a & b) & M; case '~|': return ~(a | b) & M; case '~^': return ~(a ^ b) & M; }
        break;
      }
      case '?': return ev(e.c, env) ? ev(e.a, env, w, sg) : ev(e.b, env, w, sg);
      case 'cat': return e.xs.reduce((s, x) => { const xw = width(x, env); return s << B(xw) | ev(x, env); }, 0n);
      case 'rep': { const n = Number(ev(e.n, env, 32)), aw = width(e.a, env), v = ev(e.a, env); let r = 0n; for (let i = 0; i < n; i++) r = r << B(aw) | v; return r; }
      case 'idx': { const i = ev(e.i, env); if (e.a.k === 'id') { const g = look(env, e.a.n, e.line); if (g.arr) return g.v[Number(i)] ?? 0n; return (g.v >> (i - B(g.lsb) < 0n ? 0n : i - B(g.lsb))) & 1n; } return (ev(e.a, env) >> i) & 1n; }
      case 'range': { const hi = ev(e.hi, env, 32), lo = ev(e.lo, env, 32); if (hi < lo) throw new VlogError(`[${hi}:${lo}] は上位と下位が逆です`, e.line); const g = e.a.k === 'id' ? look(env, e.a.n, e.line) : null; return (ev(e.a, env) >> (lo - B(g ? g.lsb : 0))) & mask(Number(hi - lo) + 1); }
    }
  }
  const lw = (l, env) => width(l, env);
  let changed = false, nbq = null;
  function put(l, v, env) {
    if (l.k === 'cat') { let sh = 0; for (const x of [...l.xs].reverse()) { const w = lw(x, env); put(x, (v >> B(sh)) & mask(w), env); sh += w; } return; }
    let g, sel;
    if (l.k === 'id') { g = look(env, l.n, l.line); sel = null; }
    else if (l.k === 'idx') { if (l.a.k === 'idx') { g = look(env, l.a.a.n, l.line); sel = ['mb', Number(ev(l.a.i, env)), Number(ev(l.i, env)), 1]; } else { g = look(env, l.a.n, l.line); sel = g.arr ? ['m', Number(ev(l.i, env))] : ['b', Number(ev(l.i, env)) - g.lsb, 1]; } }
    else { const hi = Number(ev(l.hi, env, 32)), lo = Number(ev(l.lo, env, 32)); if (l.a.k === 'idx') { g = look(env, l.a.a.n, l.line); sel = ['mb', Number(ev(l.a.i, env)), lo, hi - lo + 1]; } else { g = look(env, l.a.n, l.line); sel = ['b', lo - g.lsb, hi - lo + 1]; } }
    if (nbq) nbq.push([g, sel, v]); else wr(g, sel, v);
  }
  function wr(g, sel, v) {
    const ins = (o, at, w) => { const m = mask(w) << B(at); return ((o & ~m) | ((v << B(at)) & m)) & mask(g.w); };
    if (!sel) { v &= mask(g.w); if (g.v !== v) { g.v = v; changed = true; } }
    else if (sel[0] === 'b') { const n = ins(g.v, sel[1], sel[2]); if (g.v !== n) { g.v = n; changed = true; } }
    else { const i = sel[1]; if (i >= g.arr) return; const n = sel[0] === 'm' ? v & mask(g.w) : ins(g.v[i], sel[2], sel[3]); if (g.v[i] !== n) { g.v[i] = n; changed = true; } }
  }
  function ex(s, env, q) {
    switch (s.k) {
      case 'nop': return; case 'blk': for (const x of s.b) ex(x, env, q); return;
      case 'if': if (ev(s.c, env)) ex(s.a, env, q); else if (s.b) ex(s.b, env, q); return;
      case 'case': { const w = Math.max(width(s.c, env), ...s.items.flatMap(i => (i.xs || []).map(x => width(x, env)))), v = ev(s.c, env, w); for (const it of s.items) if (!it.d && it.xs.some(x => ev(x, env, w) === v)) return ex(it.s, env, q); const d = s.items.find(i => i.d); if (d) ex(d.s, env, q); return; }
      case 'ba': put(s.l, ev(s.r, env, lw(s.l, env)), env); return;
      case 'nb': { const v = ev(s.r, env, lw(s.l, env)); if (q) { nbq = q; try { put(s.l, v, env); } finally { nbq = null; } } else put(s.l, v, env); return; }
    }
  }
  const env = elab(mods[tn], '', 0);
  // always @(*) は中間値で「変化」しうるので、実行前後の信号全体で比べる
  const snap = () => [...sigs.values()].map(g => g.arr ? null : g.v);
  function settle() {
    for (let i = 0; i < 300; i++) { const b = snap(); let mem = false; for (const c of comb) { c.run(); } const a = snap(); if (!mem && a.every((v, k) => v === b[k])) return; }
    throw new VlogError('値が落ち着きません。出力が自分自身の入力に戻る「組み合わせループ」がないか確認してください', comb[0]?.line ?? 1);
  }
  const edges = () => seq.map(s => s.ev.map(([, g]) => g.v & 1n));
  function update() {
    for (let k = 0; k < 20; k++) {
      const before = last; settle(); const now = edges(), fire = seq.filter((s, i) => s.ev.some(([e], j) => before[i][j] !== now[i][j] && (e === 'posedge') === (now[i][j] === 1n)));
      last = now; if (!fire.length) return; const q = []; for (const s of fire) ex(s.s, s.env, q); for (const [g, sel, v] of q) wr(g, sel, v);
    }
  }
  for (const f of inits) f(); settle(); let last = edges();
  const topSig = n => { const g = env.get(n) ?? sigs.get(n); if (!g) throw new VlogError(`信号 ${n} がありません`, 1); return g; };
  const sim = {
    ports: mods[tn].ports.map(p => ({ dir: p.dir, name: p.name, w: env.get(p.name).w })), top: tn, sigs, history: [],
    set(o) { for (const [k, v] of Object.entries(o)) { const m = /^(.*)\[(\d+)\]$/.exec(k), g = topSig(m ? m[1] : k); if (m && g.arr) g.v[+m[2]] = B(v) & mask(g.w); else g.v = B(v) & mask(g.w); } update(); return sim; },
    get(n) { const m = /^(.*)\[(\d+)\]$/.exec(n), g = topSig(m ? m[1] : n); return Number(m && g.arr ? g.v[+m[2]] : g.v); },
    has(n) { n = n.replace(/\[\d+\]$/, ''); return !!(env.get(n) ?? sigs.get(n)); },
    rec() { sim.history.push(Object.fromEntries(sim.ports.map(p => [p.name, env.get(p.name).v]))); },
    tick(n = 1, clk = 'clk') { for (let i = 0; i < n; i++) { sim.set({ [clk]: 0 }); sim.rec(); sim.set({ [clk]: 1 }); sim.rec(); } return sim; },
  };
  return sim;
}
const api = { compile, VlogError };
if (typeof module !== 'undefined') module.exports = api; else root.VL = api;
})(typeof self !== 'undefined' ? self : this);
