// コンパイラ、GPU、OS の図
(function () {
'use strict';
const W = window.W, { wire, text, block, hex, esc } = W, RV = window.RV;
const list = (a, on, old = []) => `<ol class="codel">${a.map((c, i) => `<li class="${[].concat(on).includes(i) ? 'hi' : old.includes(i) ? 'old' : ''}">${esc(c) || '&nbsp;'}</li>`).join('')}</ol>`;
const memt = (rows, on) => `<table class="mem"><tbody>${rows.map(([k, v]) => `<tr class="${[].concat(on).includes(k) ? 'hi' : ''}"><td>${esc(k)}</td><td>${esc(v) || '&nbsp;'}</td></tr>`).join('')}</tbody></table>`;
const layers = (rows, on) => `<div class="layers">${rows.map((r, i) => typeof r === 'string' ? `<div class="sep">${esc(r)}</div>` : `<div class="${i === on ? 'hi' : ''}"><span>${esc(r[0])}</span><span>${W.inline(r[1])}</span></div>`).join('')}</div>`;

W.def('twopass', el => {
  const src = ['      li   a0, 0', 'loop: beqz a1, done', '      add  a0, a0, a1', '      addi a1, a1, -1', '      j    loop', 'done: ret'], L = [['loop', 1], ['done', 5]];
  const p = RV.assemble(src.join('\n')), dv = new DataView(p.bytes.buffer, p.bytes.byteOffset), word = i => (dv.getUint32(i * 4, true) >>> 0).toString(16).padStart(8, '0');
  W.steps(el, 13, i => {
    const two = i > 6, k = two ? i - 7 : i - 1, seen = two ? 6 : k + 1, sym = L.filter(l => l[1] < seen), a = n => '0x' + (n * 4).toString(16).padStart(2, '0');
    const CAP = i === 0 ? '上から順に翻訳すると、2行目の `beqz a1, done` で困ります。doneが何番地なのか、まだわかりません。' : !two ? `**パス1**: ${a(k)}番地。${L.some(l => l[1] === k) ? `ラベル ${L.find(l => l[1] === k)[0]} を表に書きます。` : ''}この行は4バイトなので、次は${a(k + 1)}番地です。` : k === 1 ? '**パス2**: 表を引くと、doneは0x14番地。いまは0x04なので、「16バイト先へ」と書けます。' : k === 4 ? '**パス2**: loopは0x04番地。いまは0x10なので、「12バイト前へ」です。' : `**パス2**: ${a(k)}番地の命令を、機械語にします。`;
    return { cap: CAP, html: `<div class="scroll"><table class="tbl num"><thead><tr><th>番地</th><th>ソース</th><th>機械語</th></tr></thead><tbody>${src.map((s, n) => `<tr class="${n === k && i ? 'hi' : ''}"><td>${n < seen && i ? a(n) : ''}</td><td style="white-space:pre">${esc(s)}</td><td>${two && n <= k ? word(n) : ''}</td></tr>`).join('')}</tbody></table></div><p style="margin-top:8px">ラベルの表: ${sym.length && i ? sym.map(l => `<b class="num">${l[0]} = ${a(l[1])}</b>`).join('、') : 'まだ空'}</p>` };
  });
});

// ---- 式を読んで木にする。コースの parser.py と同じ優先順位 ----
function parseExpr(s) {
  const T = s.match(/\d+|[A-Za-z_]\w*|<=|>=|==|!=|&&|\|\||[-+*\/%<>()!,]|\S/g) || []; let i = 0; const L = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  const level = n => { if (n === L.length) return unary(); let a = level(n + 1); while (L[n].includes(T[i])) { const op = T[i++]; a = ['bin', op, a, level(n + 1)]; } return a; };
  const unary = () => T[i] === '-' ? (i++, ['neg', unary()]) : T[i] === '!' ? (i++, ['not', unary()]) : atom();
  const atom = () => { const t = T[i++]; if (t === undefined) throw new Error('式が途中で終わっています'); if (/^\d/.test(t)) return ['num', Number(t)]; if (t === '(') { const e = level(0); if (T[i++] !== ')') throw new Error('閉じかっこ ) が足りません'); return e; } if (/^\w/.test(t)) { if (T[i] !== '(') return ['var', t]; i++; const as = []; while (T[i] !== ')') { as.push(level(0)); if (T[i] === ',') i++; else if (T[i] !== ')') throw new Error('閉じかっこ ) が足りません'); } i++; return ['call', t, as]; } throw new Error(`「${t}」の場所に、数か名前が必要です`); };
  const e = level(0); if (i < T.length) throw new Error(`「${T[i]}」が余っています`); return e;
}
const kids = e => e[0] === 'bin' ? [e[2], e[3]] : e[0] === 'neg' || e[0] === 'not' ? [e[1]] : e[0] === 'call' ? e[2] : [], face = e => e[0] === 'bin' ? e[1] : e[0] === 'neg' ? '-' : e[0] === 'not' ? '!' : e[0] === 'call' ? e[1] + '()' : String(e[1]);
const tuple = e => e[0] === 'bin' ? `("bin", "${e[1]}", ${tuple(e[2])}, ${tuple(e[3])})` : e[0] === 'num' ? `("num", ${e[1]})` : e[0] === 'var' ? `("var", "${e[1]}")` : e[0] === 'call' ? `("call", "${e[1]}", [${e[2].map(tuple).join(', ')}])` : `("${e[0]}", ${tuple(e[1])})`;
function treeSVG(e) {
  let n = 0, deep = 0; const put = (e, d) => { deep = Math.max(deep, d); const k = kids(e).map(c => put(c, d + 1)); return { e, d, k, x: k.length ? (k[0].x + k[k.length - 1].x) / 2 : n++ }; }, t = put(e, 0), cw = 62, w = Math.max(n * cw, 200), off = (w - n * cw) / 2; let a = '', b = '';
  const X = q => off + (q.x + .5) * cw, Y = q => 24 + q.d * 54; (function go(q) { for (const c of q.k) { a += `<path d="M${X(q)} ${Y(q)}L${X(c)} ${Y(c)}" stroke="var(--off)" stroke-width="2"/>`; go(c); } const f = face(q.e), r = Math.max(17, f.length * 4.6 + 9); b += `<rect x="${X(q) - r}" y="${Y(q) - 17}" width="${r * 2}" height="34" rx="${q.k.length ? 17 : 3}" fill="var(--${q.k.length ? 'onbg' : 'paper'})" stroke="var(--${q.k.length ? 'on' : 'off'})" stroke-width="1.8"/>` + text(X(q), Y(q) + 5.5, f, { m: 1, b: 1, s: 15 }); })(t);
  return `<svg viewBox="0 0 ${w} ${48 + deep * 54}" style="max-width:${Math.min(520, w * 1.15)}px" role="img" aria-label="構文木">${a}${b}</svg>`;
}
const exprBox = (el, val, ex, f) => { const id = W.id(), top = document.createElement('div'); top.innerHTML = `<label class="f" for="${id}">式 <input type="text" id="${id}" value="${esc(val)}" autocapitalize="off" autocomplete="off" spellcheck="false"></label><div class="row" style="margin-top:10px">${ex.map(x => `<button type="button" class="btn quiet small num" data-e="${esc(x)}">${esc(x)}</button>`).join('')}</div>`; el.append(top); const inp = top.querySelector('input'); inp.addEventListener('input', () => f(inp.value)); top.addEventListener('click', e => { if (e.target.dataset.e) { inp.value = e.target.dataset.e; f(inp.value); } }); };

W.def('ast', el => {
  const out = document.createElement('div'); const draw = s => { try { const e = parseExpr(s); out.innerHTML = `${treeSVG(e)}<pre style="margin-top:12px;white-space:pre-wrap"><code>${esc(tuple(e))}</code></pre>`; } catch (e) { out.innerHTML = `<p role="status">${esc(e.message)}</p>`; } };
  exprBox(el, '1 + 2 * 3', ['(1 + 2) * 3', '10 - 4 - 3', 'a < 5 && !b', 'f(x + 1) * 2'], draw); el.append(out); draw('1 + 2 * 3');
});

W.def('compiler', el => {
  const src = 'total = 1 + 2 * 3;', tk = ['total', '=', '1', '+', '2', '*', '3', ';'], tree = parseExpr('1 + 2 * 3'), asm = genAsm(tree).map(o => o.s).concat('sw a0, -12(s0)');
  W.steps(el, 4, i => [
    { cap: '**ソースコード**。コンピュータにとっては、文字が18個並んでいるだけです。', html: `<p class="big" style="text-align:center;padding:26px 0">${esc(src)}</p>` },
    { cap: '**字句解析**のあと。空白が消え、8個の単語になりました。', html: `<div class="row" style="justify-content:center;padding:20px 0">${tk.map(t => `<span class="big" style="background:var(--paper);border:1.5px solid var(--off);border-radius:3px;padding:2px 11px">${esc(t)}</span>`).join('')}</div>` },
    { cap: '**構文解析**のあと。`2 * 3` が下にあるので、先に計算することがわかります。', html: `<p class="num" style="text-align:center">total に入れる値:</p>${treeSVG(tree)}` },
    { cap: `**コード生成**のあと。木を下から順にたどって、${asm.length}個の命令になりました。`, html: list(asm) },
  ][i]);
});

// 式 → スタックマシンのコード。codegen.py と同じ形を出し、1命令ずつの動きも持つ
const BIN = { '+': ['add a0, a0, a1'], '-': ['sub a0, a0, a1'], '*': ['mul a0, a0, a1'], '/': ['div a0, a0, a1'], '%': ['rem a0, a0, a1'], '<': ['slt a0, a0, a1'], '>': ['slt a0, a1, a0'], '<=': ['slt a0, a1, a0', 'xori a0, a0, 1'], '>=': ['slt a0, a0, a1', 'xori a0, a0, 1'], '==': ['sub a0, a0, a1', 'seqz a0, a0'], '!=': ['sub a0, a0, a1', 'snez a0, a0'] };
function genAsm(e, out = []) {
  const o = (s, f, c) => out.push({ s, f, c });
  if (e[0] === 'num') o(`li a0, ${e[1]}`, m => { m.a0 = e[1]; }, `a0に${e[1]}を入れます。`);
  else if (e[0] === 'neg') { genAsm(e[1], out); o('neg a0, a0', m => { m.a0 = -m.a0; }, '符号を反転します。'); } else if (e[0] === 'not') { genAsm(e[1], out); o('seqz a0, a0', m => { m.a0 = +!m.a0; }, '0なら1、それ以外は0にします。'); }
  else if (e[0] === 'bin' && BIN[e[1]]) {
    genAsm(e[2], out); o('addi sp, sp, -16', m => { m.st.push('?'); }, '左の答えをしまう場所を、スタックに作ります。'); o('sw a0, 0(sp)', m => { m.st[m.st.length - 1] = m.a0; }, '左の答えをスタックにしまいます。'); genAsm(e[3], out); o('mv a1, a0', m => { m.a1 = m.a0; }, '右の答えをa1に移します。'); o('lw a0, 0(sp)', m => { m.a0 = m.st[m.st.length - 1]; }, '左の答えをa0に取り出します。'); o('addi sp, sp, 16', m => { m.st.pop(); }, 'スタックを元に戻します。');
    for (const s of BIN[e[1]]) o(s, m => { const { a0: a, a1: b } = m, k = s.split(' ')[0]; m.a0 = ({ add: a + b, sub: a - b, mul: Math.imul(a, b), div: b ? Math.trunc(a / b) : -1, rem: b ? a % b : a, slt: +(s.includes('a1, a0') ? b < a : a < b), xori: a ^ 1, seqz: +!a, snez: +!!a })[k] | 0; }, `「${e[1]}」の計算です。答えはa0に入ります。`);
  } else throw new Error('ここで試せるのは、数と + - * / % < > <= >= == != と、かっこだけです');
  return out;
}
W.def('codegen', el => {
  let ops = [], i = -1, m; const out = document.createElement('div'); const reset = () => { i = -1; m = { a0: '?', a1: '?', st: [] }; };
  const draw = () => { out.innerHTML = `<div class="two fold">${list(ops.map(o => o.s), i)}<div>${memt([['a0', m.a0], ['a1', m.a1], ...m.st.map((v, k) => [`積${k + 1}`, v]).reverse()], [])}<p style="margin-top:8px">${m.st.length ? `スタックに${m.st.length}個` : 'スタックは空'}</p></div></div><p class="cap" role="status">${i < 0 ? `${ops.length}命令になりました。1命令ずつ動かせます。` : esc(ops[i].c) + (i === ops.length - 1 ? ` <b>答えは${m.a0}</b>。スタックも元どおりです。` : '')}</p><div class="row"><button type="button" class="btn small" data-n>${i === ops.length - 1 ? '最初から' : '1命令進む'}</button><button type="button" class="btn quiet small" data-z>最後まで</button></div>`; };
  const set = s => { try { ops = genAsm(parseExpr(s)); reset(); draw(); } catch (e) { ops = []; out.innerHTML = `<p role="status">${esc(e.message)}</p>`; } };
  out.addEventListener('click', e => { const d = e.target.dataset; if (!('n' in d || 'z' in d)) return; if (i === ops.length - 1) reset(); else do { i++; ops[i].f(m); } while ('z' in d && i < ops.length - 1); draw(); out.querySelector('n' in d ? '[data-n]' : '[data-z]').focus({ preventScroll: true }); });
  exprBox(el, '1 + 2 * 3', ['7 - 2 - 1', '(1 + 2) * 3', '3 <= 5'], set); el.append(out); set('1 + 2 * 3');
});

W.def('pixels', el => {
  const GW = 16, GH = 10, id = W.id(), px = new Array(GW * GH).fill(0x002430), c = [255, 176, 80]; let x = 5, y = 3; [[7, 2], [8, 2], [6, 3], [9, 3], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [5, 5], [10, 5], [5, 6], [10, 6]].forEach(([a, b]) => { px[b * GW + a] = 0xffb050; });
  el.innerHTML = `<canvas width="${GW}" height="${GH}" tabindex="0" role="application" aria-label="16×10の画面。矢印キーで選び、スペースで塗ります"></canvas><p role="status"></p>${['赤', '緑', '青'].map((n, k) => `<label class="f" for="${id}${k}">${n} <input type="range" id="${id}${k}" data-c="${k}" min="0" max="255" value="${c[k]}"><span class="num" style="min-width:5.5em"></span></label>`).join('')}`;
  const cv = el.querySelector('canvas'), g = cv.getContext('2d'), p = el.querySelector('p'), col = () => c[0] << 16 | c[1] << 8 | c[2], h6 = n => '#' + n.toString(16).padStart(6, '0');
  cv.width = GW * 24; cv.height = GH * 24;
  const draw = () => { px.forEach((v, i) => { g.fillStyle = h6(v); g.fillRect(i % GW * 24, Math.floor(i / GW) * 24, 23, 23); }); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x * 24 + 1.5, y * 24 + 1.5, 20, 20); const n = y * GW + x; p.innerHTML = `x=${x}、y=${y} の点は <b class="num">${y} × ${GW} + ${x} = ${n}</b> 番。3バイトずつなら <span class="num">${n * 3}</span> 番地から。塗る色は <b class="num">0x${h6(col()).slice(1).toUpperCase()}</b>`; el.querySelectorAll('[data-c]').forEach((r, k) => { r.nextElementSibling.textContent = `${c[k]} = 0x${c[k].toString(16).padStart(2, '0').toUpperCase()}`; }); };
  const at = e => { const r = cv.getBoundingClientRect(); x = Math.max(0, Math.min(GW - 1, Math.floor((e.clientX - r.left) / r.width * GW))); y = Math.max(0, Math.min(GH - 1, Math.floor((e.clientY - r.top) / r.height * GH))); px[y * GW + x] = col(); draw(); };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); at(e); }); cv.addEventListener('pointermove', e => { if (cv.hasPointerCapture(e.pointerId)) at(e); });
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { x = Math.max(0, Math.min(GW - 1, x + d[0])); y = Math.max(0, Math.min(GH - 1, y + d[1])); } else if (e.key === ' ') px[y * GW + x] = col(); else return; e.preventDefault(); draw(); });
  el.addEventListener('input', e => { c[e.target.dataset.c] = +e.target.value; draw(); }); draw();
});

W.def('raster', el => {
  const GW = 24, GH = 15, S = 14, P = [[11, 1], [21, 11], [3, 13]], N = ['A', 'B', 'C']; let q = [12, 8];
  el.innerHTML = `<svg viewBox="0 0 ${GW * S} ${GH * S}" style="touch-action:none;max-width:560px" role="group" aria-label="三角形と画面の点"><g></g>${N.map((n, i) => `<g tabindex="0" role="button" data-v="${i}" style="cursor:grab" aria-label="頂点${n}。矢印キーで動かせます"><circle r="20" fill="transparent"/><circle r="9.5" fill="var(--ink)"/><text y="4.5" font-size="12.5" font-weight="700" text-anchor="middle" style="fill:var(--paper)">${n}</text></g>`).join('')}</svg><div data-o role="status"></div>`;
  const svg = el.querySelector('svg'), bg = svg.querySelector('g'), o = el.querySelector('[data-o]'), E = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), mid = v => (v + .5) * S;
  const draw = () => {
    const [A, B, C] = P, area = E(A, B, C); let s = ''; for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const w = [E(B, C, [x, y]), E(C, A, [x, y]), E(A, B, [x, y])], on = area > 0 && w.every(v => v >= 0); s += `<rect x="${x * S + .5}" y="${y * S + .5}" width="${S - 1}" height="${S - 1}" fill="var(--${on ? 'on' : 'paper'})" ${on ? 'opacity=".62"' : ''}/>`; }
    s += `<rect x="${q[0] * S}" y="${q[1] * S}" width="${S}" height="${S}" fill="none" stroke="var(--link)" stroke-width="3"/><path d="M${P.map(p => p.map(mid)).join('L')}Z" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`; bg.innerHTML = s; svg.querySelectorAll('[data-v]').forEach((g, i) => g.setAttribute('transform', `translate(${mid(P[i][0])} ${mid(P[i][1])})`));
    const w = [['edge(B, C, p)', E(B, C, q)], ['edge(C, A, p)', E(C, A, q)], ['edge(A, B, p)', E(A, B, q)]]; o.innerHTML = `<table class="tbl"><tbody>${w.map(r => `<tr><td class="num">${r[0]}</td><td class="num" style="text-align:right"><b>${r[1]}</b></td><td>${r[1] > 0 ? '内側' : r[1] < 0 ? '外側' : '線の上'}</td></tr>`).join('')}</tbody></table><p style="margin-top:8px">${area > 0 ? `点p（${q}）は${w.every(r => r[1] >= 0) ? '<b>三角形の中</b>。3つとも0以上です。' : '三角形の外。'}3つを足すと、いつも${area}（面積の2倍）です。` : area < 0 ? '頂点の並びが逆回りになりました。面積が負なので、どの点も内側になりません。' : '3つの頂点が一直線に並び、面積が0です。'}</p>`;
  };
  const cell = e => { const r = svg.getBoundingClientRect(); return [Math.max(0, Math.min(GW - 1, Math.floor((e.clientX - r.left) / r.width * GW))), Math.max(0, Math.min(GH - 1, Math.floor((e.clientY - r.top) / r.height * GH)))]; }; let drag = null;
  svg.addEventListener('pointerdown', e => { const v = e.target.closest('[data-v]'); drag = v ? +v.dataset.v : -1; svg.setPointerCapture(e.pointerId); if (drag < 0) { q = cell(e); draw(); } }); svg.addEventListener('pointermove', e => { if (drag === null) return; if (drag < 0) q = cell(e); else P[drag] = cell(e); draw(); }); for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { drag = null; });
  svg.addEventListener('keydown', e => { const v = e.target.closest('[data-v]'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v || !d) return; e.preventDefault(); const p = P[v.dataset.v]; p[0] = Math.max(0, Math.min(GW - 1, p[0] + d[0])); p[1] = Math.max(0, Math.min(GH - 1, p[1] + d[1])); draw(); }); draw();
});

W.def('mvp', el => {
  const id = W.id(), box = document.createElement('div'), sl = document.createElement('label'); sl.className = 'f'; sl.htmlFor = id; sl.innerHTML = `回す角度 <input type="range" id="${id}" min="0" max="90" value="28">`; el.append(box, sl); const V = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) V.push([x, y, z]); const ED = []; for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) if (V[i].filter((v, k) => v !== V[j][k]).length === 1) ED.push([i, j]);
  const T = 7, D = 2, f = n => (Math.abs(n) < .005 ? 0 : n).toFixed(2).replace('-', '−'), v3 = a => '(' + a.map(f).join(', ') + ')';
  const st = W.steps(box, 4, i => {
    const t = +sl.querySelector('input').value * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), M = V.map(([x, y, z]) => [x * c + z * s, y, -x * s + z * c + T]), Pj = M.map(([x, y, z]) => [x * D / z / (4 / 3), y * D / z, z]), SC = Pj.map(([x, y]) => [Math.round((x + 1) * .5 * 127), Math.round((1 - y) * .5 * 95)]);
    const lines = (P, col) => ED.map(([a, b]) => `<path d="M${P[a]}L${P[b]}" stroke="var(--${col || 'link'})" stroke-width="2"/>`).join('') + `<circle cx="${P[7][0]}" cy="${P[7][1]}" r="5" fill="var(--on)"/>`; let g, cap, at;
    if (i === 0) { const o = V.map(([x, y, z]) => [160 + x * 52 + z * 22, 96 - y * 52 - z * 16]); g = `<path d="M40 96H280M160 10V182" stroke="var(--off)"/>` + lines(o) + text(286, 100, 'x', { a: 'start' }) + text(168, 18, 'y', { a: 'start' }); cap = '**もとの頂点**。物体の真ん中を原点にした座標です。橙の点を追いかけます。'; at = v3(V[7]); }
    else if (i === 1) { const X = p => [160 + p[0] * 22, 176 - p[2] * 19]; g = `<path d="M160 176L${160 - 116} 21M160 176L${160 + 116} 21" stroke="var(--off)" stroke-dasharray="4 4"/>` + lines(M.map(X)) + `<circle cx="160" cy="176" r="7" fill="var(--ink)"/>` + text(174, 182, 'カメラ', { a: 'start' }) + text(8, 16, '真上から見た図', { a: 'start' }); cap = '**モデル変換とビュー変換**。回してから、カメラの7つ先に置きました。z が、カメラからの距離です。'; at = v3(M[7]); }
    else if (i === 2) { const o = Pj.map(([x, y]) => [160 + x * 120, 96 - y * 90]); g = `<rect x="40" y="6" width="240" height="180" fill="none" stroke="var(--off)" stroke-dasharray="4 4"/>` + lines(o) + text(46, 180, '−1', { a: 'start', s: 13 }) + text(274, 180, '1', { a: 'end', s: 13 }); cap = `**投影変換**。xとyを距離 ${f(M[7][2])} で割ります。奥の面が、手前より小さくなりました。`; at = `(${f(Pj[7][0])}, ${f(Pj[7][1])})`; }
    else { const o = SC.map(([x, y]) => [40 + (x + .5) * 1.875, 6 + (y + .5) * 1.875]); g = `<rect x="40" y="6" width="240" height="180" fill="#001820"/>` + ED.map(([a, b]) => `<path d="M${o[a]}L${o[b]}" stroke="#ffb050" stroke-width="2"/>`).join('') + `<circle cx="${o[7][0]}" cy="${o[7][1]}" r="5" fill="#fff"/>`; cap = '**ビューポート変換**。−1〜1の範囲を、横128、縦96の点の番号に直しました。yは下向きに変わります。'; at = `(${SC[7].join(', ')})`; }
    return { cap, html: `<svg viewBox="0 0 320 192" role="img" aria-label="座標変換の図">${g}</svg><p style="text-align:center">追いかけている点: <b class="num">${at}</b></p>` };
  }); sl.addEventListener('input', () => st.show());
});

W.def('zbuffer', el => {
  el.innerHTML = `<div class="row">${W.seg('描き方', [['z', 'Zバッファ'], ['ab', '橙が先'], ['ba', '青が先'], ['d', '奥行き']], 'z')}</div><canvas width="120" height="72" role="img" aria-label="突き刺さり合う2枚の三角形"></canvas><p class="cap" role="status"></p>`; const cv = el.querySelector('canvas'), g = cv.getContext('2d'), p = el.querySelector('p');
  const T = [[[[14, 12, .15], [106, 34, .85], [20, 64, .2]], [255, 176, 80]], [[[108, 8, .15], [104, 66, .2], [10, 40, .85]], [90, 190, 235]]], E = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  const NOTE = { z: '点ごとに手前のほうを残すので、突き刺さった線がきれいに出ます。描く順番は関係ありません。', ab: '記録なしで、橙、青の順に描きました。あとから描いた青が、奥にある部分まで橙を隠しています。', ba: '記録なしで、青、橙の順に描きました。順番を変えても、正しい絵にはなりません。', d: 'Zバッファの中身です。明るいほど手前。何も描いていない場所は、いちばん遠い値のままです。' };
  const draw = m => { const im = g.createImageData(120, 72), z = new Float32Array(120 * 72).fill(9), D = im.data; for (let i = 0; i < z.length; i++) { D[i * 4 + 1] = 24; D[i * 4 + 2] = 32; D[i * 4 + 3] = 255; } for (const [[a, b, c], col] of m === 'ba' ? [T[1], T[0]] : T) { const A = E(a, b, c[0], c[1]); for (let y = 0; y < 72; y++) for (let x = 0; x < 120; x++) { const u = E(b, c, x, y) / A, v = E(c, a, x, y) / A, w = E(a, b, x, y) / A; if (u < 0 || v < 0 || w < 0) continue; const d = a[2] * u + b[2] * v + c[2] * w, i = y * 120 + x; if ((m === 'z' || m === 'd') && d >= z[i]) continue; z[i] = d; for (let k = 0; k < 3; k++) D[i * 4 + k] = m === 'd' ? 255 - d * 240 : col[k] * (1.05 - d * .6); } } g.putImageData(im, 0, 0); p.textContent = NOTE[m]; };
  W.onSeg(el, draw); draw('z');
});

W.def('simt', el => {
  const C = ['lt   c, x, 0', 'if   c', '  sub  x, 0, x', 'else', '  mul  x, x, 2', 'endif'], X = [-3, 5, -1, 4, 2, -7, 6, -2], all = X.map(() => 1), neg = X.map(v => +(v < 0)), r1 = X.map(v => v < 0 ? -v : v), r2 = X.map(v => v < 0 ? -v : v * 2);
  const S = [[0, all, X, '8つのレーンが、同じ命令を同時に実行します。xの値は、レーンごとに違います。'], [1, neg, X, 'cが0のレーンは、ここから休みます。元のマスクはスタックに積みました。'], [2, neg, r1, 'xが負だった4レーンだけが、符号を反転しました。'], [3, neg.map(v => 1 - v), r1, 'マスクが入れ替わり、さっき休んでいた4レーンが働きます。'], [4, neg.map(v => 1 - v), r2, '残りの4レーンが、2倍にしました。'], [5, all, r2, 'マスクをスタックから戻し、全員が合流しました。ifとelseの両方に時間がかかっています。']]; let w = 0;
  W.steps(el, 6, i => { const [l, m, x, cap] = S[i]; w = S.slice(0, i + 1).reduce((s, q, k) => s + (k === 1 || k === 3 ? 8 : q[1].reduce((a, b) => a + b)), 0); return { cap, html: `<div>${list(C, l)}<div class="lanes" style="margin-top:12px" role="img" aria-label="実行マスク ${m.join('')}">${x.map((v, k) => `<div class="${m[k] ? 'on' : ''}">${String(v).replace('-', '−')}</div>`).join('')}</div><p style="margin-top:8px">レーン0〜7のx。実行マスク <b class="num">${m.join('')}</b></p></div>` }; });
});

W.def('ring', el => {
  let h = 0, t = 0, bell = 0, q = new Array(8).fill(''), n = 0, msg = 'CPUの側から始めてください。'; el.innerHTML = '<div></div><p class="cap" role="status"></p><div class="row"><button type="button" class="btn small" data-a="put">CPU: 1つ積む</button><button type="button" class="btn quiet small" data-a="bell">CPU: ドアベルを鳴らす</button><button type="button" class="btn quiet small" data-a="get">GPU: 1つ処理する</button></div>'; const [svg, p] = el.children;
  const draw = () => { const at = (i, r) => { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; return [170 + Math.cos(a) * r, 130 + Math.sin(a) * r]; }; svg.innerHTML = `<svg viewBox="0 0 340 260" role="img" aria-label="リングバッファ。HEADは${h}、TAILは${t}">${q.map((c, i) => { const [x, y] = at(i, 78), full = (i - h + 8) % 8 < (t - h + 8) % 8, [a, b] = at(i, 112); return `<g class="blk${full ? ' on' : ''}"><rect x="${x - 23}" y="${y - 17}" width="46" height="34" rx="3"/></g>${text(x, y + 5, full ? c : i, { m: 1, b: full, f: full ? '' : 'var(--ink2)' })}${i === h ? text(a + (a > 175 ? 6 : a < 165 ? -6 : 0), b + (i === t ? -3 : 5), 'HEAD', { b: 1, s: 13, f: 'var(--link)', a: a > 175 ? 'start' : a < 165 ? 'end' : 'middle' }) : ''}${i === t ? text(a + (a > 175 ? 6 : a < 165 ? -6 : 0), b + (i === h ? 12 : 5), 'TAIL', { b: 1, s: 13, f: 'var(--on)', a: a > 175 ? 'start' : a < 165 ? 'end' : 'middle' }) : ''}`; }).join('')}${text(170, 127, (t - h + 8) % 8 + '個', { b: 1, s: 18 })}${text(170, 146, '待っている', { s: 13 })}</svg>`; p.textContent = msg; };
  el.addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return; if (a === 'put') { if ((t + 1) % 8 === h) msg = '満杯です。TAILの次がHEADなので、GPUが進むまで待ちます。'; else { q[t] = 'C' + (++n); msg = `${t}番にコマンドC${n}を書き、TAILを${(t + 1) % 8}に進めました。GPUはまだ知りません。`; t = (t + 1) % 8; } } else if (a === 'bell') { msg = bell === t ? '新しいコマンドはありません。' : `TAILレジスタに${t}を書きました。GPUは、${t}番の手前まで読んでよいと知ります。`; bell = t; } else if (h === bell) msg = h === t ? '空です。GPUは休んでいます。' : 'GPUは、ドアベルが鳴るまで新しいコマンドに気づきません。'; else { msg = `GPUが${h}番の${q[h]}を処理し、HEADを${(h + 1) % 8}に進めました。`; h = (h + 1) % 8; } draw(); }); draw();
});

W.def('trapflow', el => {
  const code = ['0x80000108  add  t1, t1, t2', '0x8000010c  lw   t0, 0(a0)', '0x80000110  addi a0, a0, 4', '', '0x80002000  trap_entry: ...', '0x80002094  mret'];
  const S = [[1, 'U（アプリ）', '0x8000010c', '0', '0', '1', '0', 'U', [], 'アプリが動いています。ここで、タイマー割り込みが来ました。'], [1, 'U（アプリ）', '0x8000010c', '0x8000010c', '0x80000007', '1', '0', 'U', ['mepc', 'mcause'], '中断した番地をmepcに、原因をmcauseに控えます。最上位の1が割り込み、7がタイマーの印です。'], [1, 'M（カーネル）', '0x8000010c', '0x8000010c', '0x80000007', '0', '1', 'U', ['権限', 'MIE', 'MPIE', 'MPP'], 'いまの許可と権限をMPIEとMPPに控え、MIEを0にして、権限をMに上げます。'], [4, 'M（カーネル）', '0x80002000', '0x8000010c', '0x80000007', '0', '1', 'U', ['PC'], 'mtvecに書いてあった番地へ飛びました。ここからは、あなたが書いたハンドラの仕事です。'], [5, 'M（カーネル）', '0x80002094', '0x8000010c', '0x80000007', '0', '1', 'U', ['PC'], '仕事が終わり、最後の `mret` まで来ました。'], [1, 'U（アプリ）', '0x8000010c', '0x8000010c', '0x80000007', '1', '1', 'U', ['PC', '権限', 'MIE'], '控えておいた3つを戻しました。アプリは、止められたことに気づかずに `lw` から続けます。']];
  W.steps(el, 6, i => { const [l, md, pc, ep, ca, ie, pie, pp, on, cap] = S[i]; return { cap, html: `<div class="two fold">${list(code, l)}${memt([['権限', md], ['PC', pc], ['mepc', ep], ['mcause', ca], ['MIE', ie], ['MPIE', pie], ['MPP', pp]], on)}</div>` }; });
});

W.def('context', el => {
  const c = ['csrrw t6, mscratch, t6', 'sw    x1, 4(t6)  〜  x30', 'csrr  t0, mscratch', 'sw    t0, 124(t6)', 'csrr  t0, mepc', 'sw    t0, 0(t6)', 'call  trap_handler', 'lw    x1〜x30', 'lw    t6, 124(t6)', 'mret'], K = '番地K';
  const S = [[-1, '777', K, '…', '…', '…', [], 'アプリの途中で割り込まれました。t6にも、アプリの大事な値777が入っています。空いているレジスタは1本もありません。'], [0, K, '777', '…', '…', '…', ['t6', 'mscratch'], '1命令で入れ替えます。t6はコンテキストの番地になり、777はmscratchに避難しました。'], [1, K, '777', '…', 'アプリの値', '…', ['+4〜+120'], 't6を目印に、x1からx30までを順にしまいます。'], [3, K, '777', '…', 'アプリの値', '777', ['+124'], '避難していた777を、t0を経由してしまいました。これで31本全部です。'], [5, K, K, '中断した番地', 'アプリの値', '777', ['+0'], '最後にmepcをしまいます。アプリの状態は、すべてメモリの中です。'], [6, K, K, '中断した番地', 'アプリの値', '777', [], 'もうどのレジスタを使っても大丈夫。Cと同じように、ふつうの関数を呼べます。'], [7, K, K, '中断した番地', 'アプリの値', '777', ['+4〜+120'], '戻るときは逆の順です。x1からx30に、しまった値を読み込みます。'], [9, '777', K, '中断した番地', 'アプリの値', '777', ['t6'], '目印だったt6は最後に戻します。`mret` で、何もなかったようにアプリへ帰ります。']];
  W.steps(el, 8, i => { const [l, t6, ms, a, b, d, on, cap] = S[i]; return { cap, html: `<div class="two fold">${list(c, l)}<div>${memt([['t6', t6], ['mscratch', ms]], on)}<p style="margin:8px 0 4px">コンテキスト（番地Kから128バイト）</p>${memt([['+0', a], ['+4〜+120', b], ['+124', d]], on)}</div></div>` }; });
});

W.def('syscallflow', el => {
  const R = ['ユーザーモード', ['アプリ', '`li a7, 3`、`ecall`'], 'マシンモード', ['trap_entry', 'レジスタを全部しまう'], ['do_syscall', '`mepc` を4進め、a7で表を引く'], ['sys_time', '時計を読む'], ['trap_return', 'レジスタを戻して `mret`']];
  const S = [[1, '…', '…', '…', [], 'アプリが、a7に3（time）を入れて `ecall` を実行します。引数があれば、a0から順に入れます。'], [3, '3', '？', '0x80010020', ['a7', 'mepc'], '例外が起きて、カーネルに入りました。a7もmepcも、コンテキストにしまいます。mepcは `ecall` 自身の番地です。'], [4, '3', '？', '0x80010024', ['mepc'], '`ecall` の次に戻れるように、mepcを4進めます。a7が表の範囲内かを確かめてから、3番の関数を呼びます。'], [5, '3', '？', '0x80010024', [], 'カーネルの権限で、時計を読みます。答えは、ふつうの関数と同じくa0で返ります。'], [4, '3', '48213', '0x80010024', ['a0'], '答えを、コンテキストのa0の場所に書きます。いまのa0に入れても、アプリには届きません。'], [6, '3', '48213', '0x80010024', [], 'コンテキストを読み込みます。このとき、a0に答えが入ります。'], [1, '3', '48213', '0x80010024', ['a0'], 'アプリに戻りました。`ecall` が、答えを返す1つの命令のように見えます。']];
  W.steps(el, 7, i => { const [l, a7, a0, ep, on, cap] = S[i]; return { cap, html: `<div class="two fold">${layers(R, l)}<div><p style="margin-bottom:6px">コンテキストの中身</p>${memt([['a7', a7], ['a0', a0], ['mepc', ep]], on)}</div></div>` }; });
});

W.def('sched', el => {
  const id = W.id(); let q = 4; el.innerHTML = `<label class="f" for="${id}">交代の間隔 <input type="range" id="${id}" min="1" max="20" value="${q}"><span class="num" id="${id}v"></span></label><div class="gantt" role="img" aria-label="3つのプロセスが順に動く様子"></div><p role="status"></p>`; const g = el.querySelector('.gantt'), p = el.querySelector('p'), COST = .15;
  const draw = () => { const P = [['シェル', 12, 'a'], ['デモ', 20, 'b'], ['計算', 16, 'c']], left = P.map(x => x[1]), T = []; let k = 0, sw = 0; while (left.some(Boolean)) { if (left[k]) { for (let i = 0; i < q && left[k]; i++) { T.push(k); left[k]--; } if (left.some((v, j) => v && j !== k)) sw++; } k = (k + 1) % 3; } g.innerHTML = P.map((x, j) => `<span>${x[0]}</span><span class="bar">${T.map(v => `<i class="${v === j ? x[2] : ''}"></i>`).join('')}</span>`).join(''); const wait = T.indexOf(2), over = sw * COST; document.getElementById(id + 'v').textContent = q; p.innerHTML = `交代は <b class="num">${sw}</b> 回。3番目の「計算」が動き始めるまで <b class="num">${wait}</b>。交代1回の手間を${COST}とすると、全体の${(over / (48 + over) * 100).toFixed(1)}%が手間に消えます。`; };
  el.addEventListener('input', e => { q = +e.target.value; draw(); }); draw();
});

W.def('mmu', el => {
  const id = W.id(), PS = { A: { 1: { 0: 0x80010, 1: 0x80011, 3: 0x80017 } }, B: { 1: { 0: 0x80020, 1: 0x80023 } } }; let pr = 'A';
  el.innerHTML = `<div class="row">${W.seg('プロセス', [['A', 'プロセスA'], ['B', 'プロセスB']], 'A')}</div><label class="f" for="${id}">仮想アドレス <input type="text" id="${id}" value="0x00401abc" autocapitalize="off" spellcheck="false"></label><div class="row">${['0x00400010', '0x00401abc', '0x00403004', '0x00800000'].map(a => `<button type="button" class="btn quiet small num" data-e="${a}">${a}</button>`).join('')}</div><div data-o role="status"></div>`; const inp = el.querySelector('input'), o = el.querySelector('[data-o]');
  const draw = () => { const s = inp.value.trim(); if (!/^(0x)?[0-9a-f]{1,8}$/i.test(s)) { o.textContent = '16進数で8桁までの番地を入れてください'; return; } const a = parseInt(s, 16) >>> 0, v1 = a >>> 22, v0 = a >>> 12 & 1023, off = a & 4095, t = PS[pr][v1], pn = t?.[v0], b = a.toString(2).padStart(32, '0'); const tab = (n, cur, val, all) => `<p style="margin-bottom:4px">${n}</p><table class="mem"><tbody>${[...new Set([...all, cur])].sort((x, y) => x - y).slice(0, 6).map(i => `<tr class="${i === cur ? 'hi' : ''}"><td>[${i}]</td><td>${val(i) || '（なし）'}</td></tr>`).join('')}</tbody></table>`;
    o.innerHTML = `<div class="fields"><span class="f-rs2" style="flex:10">${b.slice(0, 10)}<small>VPN1 = ${v1}</small></span><span class="f-rs1" style="flex:10">${b.slice(10, 20)}<small>VPN0 = ${v0}</small></span><span class="f-op" style="flex:12">${b.slice(20)}<small>0x${off.toString(16).padStart(3, '0')}</small></span></div><div class="two fold" style="margin-top:12px"><div>${tab('1段目の表', v1, i => PS[pr][i] ? '2段目の表へ' : '', [0, 1, 2])}</div><div>${t ? tab(`2段目の表（${v1}番）`, v0, i => t[i] ? 'ページ 0x' + t[i].toString(16) : '', [0, 1, 2, 3]) : '<p>2段目の表がありません</p>'}</div></div><p style="margin-top:10px">${pn ? `物理アドレスは <b class="num">0x${pn.toString(16)}<span style="color:var(--link)">${off.toString(16).padStart(3, '0')}</span></b>。下の3桁は変わりません。` : '<b>ページフォルト</b>。表に行き先がないので、CPUはトラップを起こしてOSに知らせます。'}</p>`; };
  inp.addEventListener('input', draw); W.onSeg(el, v => { pr = v; draw(); }); el.addEventListener('click', e => { if (e.target.dataset.e) { inp.value = e.target.dataset.e; draw(); } }); draw();
});

W.def('fs', el => {
  const N = 48, own = new Array(N).fill(null), F = []; let cur = 'boot.s', seq = 0; const free = () => own.findIndex((v, i) => i >= 10 && v === null), add = (name, size) => { const n = Math.ceil(size / 256), need = n + (n > 11 ? 1 : 0); if (own.slice(10).filter(v => v === null).length < need) return false; const f = { name, size, ino: F.length ? Math.max(...F.map(x => x.ino)) + 1 : 1, b: [], ind: null }; for (let i = 0; i < n; i++) { if (i === 11) { f.ind = free(); own[f.ind] = name; } const b = free(); own[b] = name; f.b.push(b); } F.push(f); return true; }; own[10] = '/'; add('boot.s', 700); add('shell.c', 3300); add('note.txt', 500); let msg = '';
  el.innerHTML = '<div class="blocks" role="img" aria-label="ディスクのブロック"></div><div class="row" data-f role="group" aria-label="ファイル"></div><p class="cap" role="status"></p><div class="row"><button type="button" class="btn small" data-a="new">1,000バイトのファイルを作る</button><button type="button" class="btn quiet small" data-a="del">選んだファイルを消す</button></div>'; const g = el.children[0], fl = el.children[1], p = el.children[2];
  const draw = () => { const f = F.find(x => x.name === cur); g.innerHTML = own.map((v, i) => `<span class="${i < 2 ? 'u' : i < 10 ? 'p' : f && i === f.ind ? 't' : f && f.b.includes(i) ? 'q' : v ? 'u' : ''}">${i}</span>`).join(''); fl.innerHTML = F.map(x => `<button type="button" class="btn quiet small num" data-n="${x.name}" aria-pressed="${x === f}" ${x === f ? 'style="background:var(--onbg)"' : ''}>${x.name}</button>`).join(''); p.innerHTML = msg || (f ? `${f.name}はinode ${f.ino}番、${f.size.toLocaleString()}バイト。中身はブロック <b class="num">${f.b.join(' ')}</b>${f.ind ? `。12個目からの番号は、間接ブロック <b class="num">${f.ind}</b> に書いてあります` : ''}。` : '0がスーパーブロック、1がビットマップ、2〜9がinodeの表、10がルートフォルダです。'); msg = ''; };
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) cur = b.dataset.n; else if (b.dataset.a === 'new') { const n = `new${++seq}.txt`; if (add(n, 1000)) cur = n; else { seq--; msg = 'ディスクがいっぱいです。どれかを消してください。'; } } else { const i = F.findIndex(x => x.name === cur); if (i < 0) msg = '消すファイルを選んでください。'; else { own.forEach((v, k) => { if (v === cur) own[k] = null; }); F.splice(i, 1); msg = `${esc(cur)}を消しました。空いた場所は、次に作るファイルが前から順に使います。`; cur = ''; } } draw(); }); draw();
});

W.def('journey', el => {
  const R = ['ユーザーモード', ['シェルのC', '`putc(\'A\')`'], ['putc', '`li a7, 1`、`ecall`'], 'マシンモード', ['CPU', 'トラップを起こす'], ['trap_entry', '31本をしまう'], ['do_syscall', '1番の関数を探す'], ['uart_putc', 'UARTに書く'], '回路', ['バス', '番地を見て取り次ぐ'], ['UART', '1ビットずつ送る']];
  const S = [[1, 'コンパイラは、`\'A\'` を65としてa0に入れ、`call putc` に翻訳しました。'], [2, 'a7に1（putcの番号）を入れて `ecall`。アプリにできるのは、ここまでです。'], [4, 'あなたのCPUが権限をMに上げ、mepcとmcauseを控えて、mtvecへ飛びます。'], [5, 'アプリのレジスタを、コンテキストに全部しまいます。'], [6, 'コンテキストからa7を読み、表の1番にある `uart_putc` を呼びます。'], [7, '送れる状態になるまで待ってから、`sb a0, 0(t0)` で0x10000000番地に65を書きます。'], [9, 'バスは0x10000000を見て、メモリではなくUARTへの用事だと判断します。'], [10, 'UARTが、65を0と1の波にして送り出します。端末に「A」が出ました。']];
  W.steps(el, 8, i => ({ cap: S[i][1], html: layers(R, S[i][0]) }));
});

W.def('bus', el => {
  const id = W.id(), D = [[0x00100000, 4, '電源', '0x5555を書くと切れます'], [0x02004000, 8, 'タイマー（MTIMECMP）', '割り込む時刻'], [0x0200bff8, 8, 'タイマー（MTIME）', 'いまの時刻'], [0x10000000, 8, 'UART', '1文字の送受信'], [0x20000000, 128 * 96 * 4, '画面', ''], [0x30000000, 16, 'GPU', 'リングの場所とHEAD、TAIL'], [0x80000000, 0x100000, 'メモリ', '']];
  el.innerHTML = `<label class="f" for="${id}">番地 <input type="text" id="${id}" value="0x10000000" autocapitalize="off" spellcheck="false"></label><div class="row">${['0x80000400', '0x20001204', '0x3000000c', '0x00000000'].map(a => `<button type="button" class="btn quiet small num" data-e="${a}">${a}</button>`).join('')}</div><div class="layers"></div><p class="cap" role="status"></p>`; const inp = el.querySelector('input'), g = el.querySelector('.layers'), p = el.querySelector('p');
  const draw = () => { const ok = /^(0x)?[0-9a-f]{1,8}$/i.test(inp.value.trim()), a = ok ? parseInt(inp.value, 16) >>> 0 : -1, k = D.findIndex(d => a >= d[0] && a < d[0] + d[1]); g.innerHTML = D.map((d, i) => `<div class="${i === k ? 'hi' : ''}"><span class="num">${hex(d[0])}</span><span>${d[2]}</span></div>`).join(''); if (!ok) { p.textContent = '16進数で8桁までの番地を入れてください'; return; } if (k < 0) { p.innerHTML = 'この番地には、何もつながっていません。<b>BusError</b> になり、CPUがトラップを起こします。'; return; } const o = a - D[k][0], n = o >> 2; p.innerHTML = `<b>${D[k][2]}</b>の先頭から${o.toLocaleString()}バイト目です。${k === 4 ? `画面の x=${n % 128}、y=${Math.floor(n / 128)} の点。` : k === 5 ? `${['BASE', 'SIZE', 'HEAD', 'TAIL'][n]} レジスタ${n === 3 ? '。書くとドアベルが鳴ります' : ''}。` : k === 3 ? (o === 0 ? '読むと受信、書くと送信。' : o === 5 ? '状態のレジスタ。' : '') : D[k][3] ? D[k][3] + '。' : ''}`; };
  inp.addEventListener('input', draw); el.addEventListener('click', e => { if (e.target.dataset.e) { inp.value = e.target.dataset.e; draw(); } }); draw();
});

W.def('boot', el => {
  const S = [['firmware.py', 'ディスクを読む', 'fs.py', 'ファイルシステムから、OSのソースコードを取り出します。'], ['コンパイラ', 'C → アセンブリ', 'lexer.py、parser.py、codegen.py', 'シェルとデモのCを翻訳します。'], ['アセンブラ', 'アセンブリ → 機械語', 'encode.py、asm.py', 'カーネル、GPUドライバ、2つのアプリを、1つの機械語にまとめます。'], ['メモリ', '機械語を置く', 'ram.py、bus.py', '0x80000000番地から順に置きます。'], ['CPU', '`_start` から実行', 'decoder.py、alu.py、cpu.py、trap.py', 'Mモードで最初の命令を読みます。カーネルが目を覚まし、トラップの入口を用意します。'], ['カーネル', 'プロセスを2つ作る', 'uart.s、gpu.s、trap.s、syscall.s、sched.s', 'ユーザーモードに降りて、シェルの `main` が始まります。端末に、最初の文字が出ます。']];
  W.steps(el, 6, i => ({ cap: S[i][3], html: layers(S.map(s => [s[0], s[1]]), i) + `<p style="margin-top:10px">使う部品: <b class="num">${S[i][2]}</b></p>` }));
});
})();
