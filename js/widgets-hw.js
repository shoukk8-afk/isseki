// 回路と CPU の図
(function () {
'use strict';
const W = window.W, { wire, dot, text, nand, block, bit, hex, esc } = W, RV = window.RV, nd = (a, b) => a && b ? 0 : 1;
const s32 = n => n | 0;

W.def('cmos', el => {
  const v = { A: 0, B: 0 }; el.innerHTML = '<div></div><div class="row"></div><p class="cap" role="status"></p>'; const [svg, row, cap] = el.children;
  // 縦のスイッチ。つながっていればまっすぐ、切れていれば斜めに開く
  const sw = (x, y, on, name, val, kind, c) => wire(`M${x} ${y}v14M${x} ${y + 50}v14`, c) + (on ? wire(`M${x} ${y + 14}v36`, c) : `<path d="M${x} ${y + 50}l-15-31" stroke="var(--off)" stroke-width="3" fill="none"/>`) + `<circle cx="${x}" cy="${y + 14}" r="3" fill="var(--ink)"/><circle cx="${x}" cy="${y + 50}" r="3" fill="var(--ink)"/>` + text(x + 12, y + 29, `${name}=${val}`, { a: 'start', b: 1, m: 1 }) + text(x + 12, y + 45, `${kind} ${on ? 'つながる' : '切れる'}`, { a: 'start', s: 12.5 });
  const draw = () => {
    const { A, B } = v, up = !A || !B, out = up ? 1 : 0;
    svg.innerHTML = `<svg viewBox="0 0 340 292" role="img" aria-label="NANDの回路。A=${A}、B=${B}、出力=${out}">${wire('M52 22H244', 1)}${text(48, 15, '電源（1）', { a: 'start', s: 13 })}
      ${sw(62, 22, !A, 'A', A, 'pMOS', !A)}${sw(192, 22, !B, 'B', B, 'pMOS', !B)}${wire('M62 86v14H192M192 86v14M127 100v22', out)}${wire('M127 111H296', out)}${dot(127, 111, out)}<circle cx="306" cy="111" r="15" fill="var(--${out ? 'onbg' : 'paper'})" stroke="var(--${out ? 'on' : 'off'})" stroke-width="2"/>${text(306, 117, out, { b: 1, s: 17, m: 1 })}${text(306, 145, '出力', { s: 13 })}
      ${sw(127, 122, A, 'A', A, 'nMOS', A && out)}${sw(127, 186, B, 'B', B, 'nMOS', 0)}${wire('M127 250v14M92 264h70', 0)}${text(127, 283, 'グラウンド（0）', { s: 13 })}</svg>`;
    row.innerHTML = `<span class="lab">A ${bit('A', A, '入力A')}</span><span class="lab">B ${bit('B', B, '入力B')}</span>`;
    cap.textContent = up ? `上のpMOSが${!A && !B ? '2個とも' : (!A ? 'A' : 'B') + 'だけ'}つながり、出力は電源につながって1。下の道は切れています。` : '上のpMOSは両方切れ、下のnMOSが2個ともつながったので、出力はグラウンドにつながって0。';
  }; W.onBit(el, k => { v[k] ^= 1; draw(); }); draw();
});

W.def('xor', el => {
  const v = { A: 1, B: 0 }; el.innerHTML = '<div></div><div class="row"></div>'; const [svg, row] = el.children;
  const draw = () => {
    const { A, B } = v, m = nd(A, B), t = nd(A, m), u = nd(m, B), o = nd(t, u);
    svg.innerHTML = `<svg viewBox="0 0 340 176" role="img" aria-label="NAND4個のXOR。A=${A}、B=${B}、出力=${o}">
      ${wire('M22 32H150', A)}${wire('M44 32V80H66', A)}${wire('M22 144H150', B)}${wire('M44 144V96H66', B)}${wire('M106 88H128M128 88V48H150M128 88V128H150', m)}${wire('M190 40H214V80H236', t)}${wire('M190 136H214V96H236', u)}${wire('M276 88H308', o)}
      ${dot(44, 32, A)}${dot(44, 144, B)}${dot(128, 88, m)}${nand(66, 88, m)}${nand(150, 40, t)}${nand(150, 136, u)}${nand(236, 88, o)}
      ${text(12, 37, 'A', { b: 1 })}${text(12, 149, 'B', { b: 1 })}${text(324, 94, o, { b: 1, s: 18, m: 1 })}${text(116, 80, m, { m: 1, s: 13 })}${text(202, 33, t, { m: 1, s: 13 })}${text(202, 155, u, { m: 1, s: 13 })}</svg>`;
    row.innerHTML = `<span class="lab">A ${bit('A', A, '入力A')}</span><span class="lab">B ${bit('B', B, '入力B')}</span><span>${A} XOR ${B} = <b class="num">${o}</b></span>`;
  }; W.onBit(el, k => { v[k] ^= 1; draw(); }); draw();
});

W.def('adder', el => {
  let a = 0b01011110, b = 0b00000011; const g = document.createElement('div'); g.className = 'grid8'; el.append(g); const p = document.createElement('p'); p.setAttribute('role', 'status'); el.append(p);
  const draw = () => {
    const c = [0]; let s = 0; for (let i = 0; i < 8; i++) { const x = a >> i & 1, y = b >> i & 1, t = x + y + c[i]; s |= (t & 1) << i; c.push(t >> 1); }
    const I = [7, 6, 5, 4, 3, 2, 1, 0]; let run = 0, best = 0; for (let i = 1; i <= 8; i++) { run = c[i] ? run + 1 : 0; best = Math.max(best, run); }
    g.innerHTML = `<span class="h">桁上がり</span>${I.map(i => `<span class="v${c[i] ? ' on' : ''}">${c[i] ? 1 : '·'}</span>`).join('')}<span class="h">A</span>${I.map(i => bit('a' + i, a >> i & 1, `Aの${1 << i}の位`)).join('')}<span class="h">B</span>${I.map(i => bit('b' + i, b >> i & 1, `Bの${1 << i}の位`)).join('')}<span class="h">答え</span>${I.map(i => `<span class="v${s >> i & 1 ? ' on' : ''}">${s >> i & 1}</span>`).join('')}`;
    p.innerHTML = `<b class="num">${a} + ${b} = ${s}</b>${c[8] ? '。いちばん上から桁上がりがあふれ、256が消えました。' : best > 1 ? `。桁上がりが${best}桁つづけて伝わりました。` : '。'}`;
  }; W.onBit(el, k => { const i = +k.slice(1); if (k[0] === 'a') a ^= 1 << i; else b ^= 1 << i; draw(); }); draw();
});

W.def('twos', el => {
  let v = 0b11111011; el.innerHTML = '<div class="grid8"></div><div class="two"><p></p><p></p></div><div class="row"><button type="button" class="btn quiet small" data-x="inv">全ビットを反転</button><button type="button" class="btn quiet small" data-x="inc">1を足す</button></div>';
  const g = el.children[0], [u, s] = el.children[1].children, I = [7, 6, 5, 4, 3, 2, 1, 0];
  const draw = () => { g.innerHTML = `<span class="h">重み</span>${I.map(i => `<span style="font-size:13px" class="num">${i === 7 ? '±' : ''}${1 << i}</span>`).join('')}<span class="h">ビット</span>${I.map(i => bit(i, v >> i & 1, (1 << i) + 'の位')).join('')}`; const sv = v > 127 ? v - 256 : v; u.innerHTML = `符号なしで読む<br><b class="big">${v}</b><br>最上位は +128`; s.innerHTML = `符号つきで読む<br><b class="big">${sv}</b><br>最上位は −128`; };
  W.onBit(el, k => { v ^= 1 << k; draw(); }); el.addEventListener('click', e => { const x = e.target.dataset.x; if (x === 'inv') v ^= 255; else if (x === 'inc') v = v + 1 & 255; else return; draw(); }); draw();
});

W.def('alu', el => {
  let a = 12, b = -5, sel = 'sub'; const id = W.id();
  const OPS = [['add', 'a + b', () => a + b], ['sub', 'a − b', () => a - b], ['and', '両方1の桁', () => a & b], ['or', 'どちらか1の桁', () => a | b], ['xor', '違う桁', () => a ^ b], ['slt', 'a < b（符号つき）', () => a < b ? 1 : 0], ['sltu', 'a < b（符号なし）', () => a >>> 0 < b >>> 0 ? 1 : 0], ['sll', '左にずらす', () => a << (b & 31)], ['srl', '右にずらす（0で埋める）', () => a >>> (b & 31)], ['sra', '右にずらす（符号で埋める）', () => a >> (b & 31)]];
  el.innerHTML = `<div class="row"><label class="f" for="${id}a">a <input type="number" id="${id}a" value="${a}"></label><label class="f" for="${id}b">b <input type="number" id="${id}b" value="${b}"></label><label class="f" for="${id}s">選ぶ演算 <select id="${id}s">${OPS.map(o => `<option ${o[0] === sel ? 'selected' : ''}>${o[0]}</option>`).join('')}</select></label></div><table class="tbl"><tbody></tbody></table><p role="status"></p>`;
  const tb = el.querySelector('tbody'), p = el.lastChild; const draw = () => { tb.innerHTML = OPS.map(o => { const r = o[2]() | 0; return `<tr class="${o[0] === sel ? 'hi' : ''}"><td class="num">${o[0]}</td><td>${esc(o[1])}</td><td class="num" style="text-align:right">${hex(r)}</td></tr>`; }).join(''); const r = OPS.find(o => o[0] === sel)[2]() | 0; p.innerHTML = `10個の答えが同時にでき、最後のMUXが <b class="num">${sel}</b> の <b class="num">${r}</b> だけを通します。`; };
  el.addEventListener('input', e => { if (e.target.tagName === 'SELECT') sel = e.target.value; else { const n = Number(e.target.value) | 0; if (e.target.id.endsWith('a')) a = n; else b = n; } draw(); }); draw();
});

W.def('latch', el => {
  let q = 0, S = 1, R = 1, t = 0; el.innerHTML = '<div></div><div class="row"><button type="button" class="btn quiet small" data-p="S">Sを一瞬0にする</button><button type="button" class="btn quiet small" data-p="R">Rを一瞬0にする</button></div><p role="status"></p>'; const [svg, , p] = el.children;
  const draw = () => { const nq = nd(q, R), o = q; svg.innerHTML = `<svg viewBox="0 0 340 190" role="img" aria-label="SRラッチ。S=${S}、R=${R}、Q=${o}">${wire('M40 38H140', S)}${wire('M40 152H140', R)}${wire('M180 46H290', o)}${wire('M180 144H290', nq)}${wire('M214 46V80L110 112V136H140', o)}${wire('M236 144V112L122 80V54H140', nq)}${dot(214, 46, o)}${dot(236, 144, nq)}${nand(140, 46, o)}${nand(140, 144, nq)}${text(24, 43, 'S', { b: 1 })}${text(24, 157, 'R', { b: 1 })}${text(58, 31, S, { m: 1 })}${text(58, 145, R, { m: 1 })}${text(314, 52, `Q=${o}`, { b: 1, m: 1, s: 16 })}${text(314, 150, nq, { m: 1, s: 16 })}</svg>`; p.textContent = S && R ? `SもRも1。2個のNANDが支え合って、Q=${o} を覚えています。` : `${S ? 'R' : 'S'}が0の間に、Qが${o}に決まりました。`; };
  el.addEventListener('click', e => { const k = e.target.dataset.p; if (!k) return; clearTimeout(t); S = R = 1; if (k === 'S') { S = 0; q = 1; } else { R = 0; q = 0; } draw(); t = setTimeout(() => { S = R = 1; draw(); }, 1100); }); draw();
});

W.def('dff', el => {
  let clk = 0, d = 1, m = 1, q = 0, h = [[0, 0, 0], [1, 0, 0], [0, 1, 0]]; el.innerHTML = '<div></div><div class="row"></div><p class="cap" role="status"></p>'; const [svg, row, cap] = el.children; h.push([clk, d, q]);
  const draw = msg => {
    const N = 16, x0 = 44, cw = (336 - x0) / N, hs = h.slice(-N); let g = ''; ['clk', 'd', 'Q'].forEach((n, k) => { const y = 108 + k * 34; let p = ''; hs.forEach((r, i) => p += `${i ? 'L' : 'M'}${x0 + i * cw} ${y + (r[k] ? 0 : 20)}H${x0 + (i + 1) * cw}`); g += text(4, y + 16, n, { a: 'start', m: 1 }) + `<path d="${p}" fill="none" stroke="var(--${k === 2 ? 'on' : 'link'})" stroke-width="2.4"/>`; });
    const door = (x, open, v, n) => `<g class="blk${open ? ' on' : ''}"><rect x="${x}" y="16" width="86" height="58" rx="3"/></g>` + text(x + 43, 34, n, { s: 13 }) + text(x + 43, 54, v, { m: 1, b: 1, s: 18 }) + text(x + 43, 90, open ? '開いている' : '閉じている', { s: 13 });
    svg.innerHTML = `<svg viewBox="0 0 340 204" role="img" aria-label="Dフリップフロップ。クロック${clk}、入力${d}、出力${q}">${wire('M34 45H66', d)}${wire('M152 45H190', m)}${wire('M276 45H306', q)}${text(20, 51, 'd=' + d, { m: 1 })}${door(66, !clk, m, '前段')}${door(190, clk, q, '後段')}${text(323, 51, 'Q=' + q, { m: 1, b: 1 })}${g}</svg>`;
    row.innerHTML = `<button type="button" class="btn small" data-c>${clk ? 'クロックを0に下げる' : 'クロックを1に上げる'}</button><span class="lab">d ${bit('d', d, '入力d')}</span>`; cap.textContent = msg || 'dをいつ変えても、Qが変わるのはクロックが上がる瞬間だけです。試してください。';
  };
  W.onBit(el, () => { d ^= 1; if (!clk) m = d; h.push([clk, d, q]); draw(clk ? 'クロックが1の間は前段が閉じているので、dの変化は中に入りません。' : '前段は開いているのでdを取り込みましたが、後段が閉じているのでQは変わりません。'); });
  el.addEventListener('click', e => { if (!('c' in e.target.dataset)) return; const o = q; clk ^= 1; if (clk) q = m; else m = d; h.push([clk, d, q]); draw(clk ? `立ち上がり。後段が開いて、Qが${o === q ? q + 'のまま' : q + 'になりました'}。` : '前段が開き、次の値を取り込みます。Qは変わりません。'); el.querySelector('[data-c]').focus({ preventScroll: true }); }); draw();
});

W.def('decoder', el => {
  let v = 5; el.innerHTML = '<div class="row"></div><table class="tbl tight num"><thead><tr><th>線</th><th>a2</th><th>a1</th><th>a0</th><th>AND</th></tr></thead><tbody></tbody></table>'; const [row, tb] = [el.children[0], el.querySelector('tbody')];
  const draw = () => { row.innerHTML = `番地 ${[2, 1, 0].map(i => bit(i, v >> i & 1, 'a' + i)).map(b => `<span style="width:52px">${b}</span>`).join('')} = <b class="num">${v}</b>`; tb.innerHTML = Array.from({ length: 8 }, (_, n) => `<tr class="${n === v ? 'hi' : ''}"><td>${n}番</td>${[2, 1, 0].map(i => { const w = n >> i & 1, ok = (v >> i & 1) === w; return `<td>${w ? '' : 'NOT '}a${i}=${ok ? '<b>1</b>' : 0}</td>`; }).join('')}<td>${n === v ? '<b>1</b>' : 0}</td></tr>`).join(''); };
  W.onBit(el, k => { v ^= 1 << k; draw(); }); draw();
});

const KIND = n => /^op/.test(n) ? 'op' : n === 'rd' ? 'rd' : n === 'rs1' ? 'rs1' : n === 'rs2' ? 'rs2' : /^(f|funct)/.test(n) ? 'f' : 'imm';
W.def('encode', el => {
  const id = W.id(); el.innerHTML = `<label class="f" for="${id}">命令 <input type="text" id="${id}" value="addi a0, a0, 5" autocapitalize="off" spellcheck="false"></label><div class="row">${['add a0, a1, a2', 'addi a0, a0, -1', 'lw t0, 8(sp)', 'sw t0, 8(sp)', 'lui a0, 0x12345'].map(x => `<button type="button" class="btn quiet small num" data-i="${x}">${x}</button>`).join('')}</div><div data-o role="status"></div>`;
  const inp = el.querySelector('input'), o = el.querySelector('[data-o]');
  const draw = () => { try { const p = RV.assemble(inp.value); if (p.bytes.length < 4) throw new Error('命令を1つ書いてください'); const w = new DataView(p.bytes.buffer).getInt32(0, true), f = RV.fields(w); const more = p.lineOf.size > 1 ? `<p>疑似命令なので、${p.lineOf.size}つの命令になりました。その1つめです。</p>` : '';
    o.innerHTML = `${more}<p>16進数で <b class="big">${hex(w)}</b>（${f.type}形式）</p><div class="fields" style="margin-top:8px">${f.parts.map(x => `<span class="f-${KIND(x.name)}" style="flex:${x.bits.length} 1 0">${x.bits}</span>`).join('')}</div><table class="tbl" style="margin-top:10px"><tbody>${f.parts.map(x => `<tr><td><span class="f-${KIND(x.name)} num" style="padding:2px 6px">${esc(x.name)}</span></td><td class="num">${x.hi}〜${x.lo}</td><td class="num">${parseInt(x.bits, 2)}</td><td>${/^r[ds]/.test(x.name) ? RV.ABI[parseInt(x.bits, 2)] + ' レジスタ' : ''}</td></tr>`).join('')}</tbody></table>${f.imm !== undefined && f.imm !== null && f.type !== 'R' ? `<p style="margin-top:8px">即値をつなぎ直すと <b class="num">${f.imm}</b></p>` : ''}`; } catch (e) { o.textContent = e.message; } };
  inp.addEventListener('input', draw); el.addEventListener('click', e => { if (e.target.dataset.i) { inp.value = e.target.dataset.i; draw(); } }); draw();
});

W.def('formats', el => {
  const F = { R: [['f7', 7], ['rs2', 5], ['rs1', 5], ['f3', 3], ['rd', 5], ['op', 7]], I: [['imm[11:0]', 12], ['rs1', 5], ['f3', 3], ['rd', 5], ['op', 7]], S: [['imm[11:5]', 7], ['rs2', 5], ['rs1', 5], ['f3', 3], ['imm[4:0]', 5], ['op', 7]], B: [['imm[12|10:5]', 7], ['rs2', 5], ['rs1', 5], ['f3', 3], ['imm[4:1|11]', 5], ['op', 7]], U: [['imm[31:12]', 20], ['rd', 5], ['op', 7]], J: [['imm[20|10:1|11|19:12]', 20], ['rd', 5], ['op', 7]] };
  let pick = null; el.innerHTML = '<div class="fmt"></div><p class="cap" role="status"></p>'; const [g, c] = el.children, NOTE = { rd: '行き先のレジスタ。S形式とB形式には、行き先がないのでありません。', rs1: '1つめの材料のレジスタ。ある書式では、いつもビット19〜15です。', rs2: '2つめの材料のレジスタ。いつもビット24〜20です。', f: '命令の細かい種類を表します。f3 は3ビット、f7 は7ビットです。', op: '命令の大きな種類です。いつも下の7ビットなので、ここを見れば書式がわかります。', imm: '命令に埋め込まれた数（即値）です。符号のビットは、どの書式でもいちばん上のビット31にあります。' };
  const draw = () => { g.innerHTML = Object.entries(F).map(([k, fs]) => `<b>${k}</b><div class="fields">${fs.map(([n, w]) => { const kd = KIND(n), sh = n.replace(/\[.*/, ''); return `<span class="f-${kd}" style="flex:${w} 1 0;${pick && pick !== kd ? 'opacity:.3' : ''}" title="${n}"><small>${sh}</small></span>`; }).join('')}</div>`).join(''); c.textContent = pick ? NOTE[pick] : '左がビット31、右がビット0です。項目を選ぶと、同じ種類だけが残ります。'; };
  const r = document.createElement('div'); r.className = 'row'; r.innerHTML = [['rd', 'rd'], ['rs1', 'rs1'], ['rs2', 'rs2'], ['imm', '即値'], ['f', 'f3とf7'], ['op', 'op']].map(([k, t]) => `<button type="button" class="btn quiet small" data-k="${k}">${t}</button>`).join(''); el.append(r); r.addEventListener('click', e => { const k = e.target.dataset.k; if (k) { pick = pick === k ? null : k; draw(); } }); draw();
});

W.def('datapath', el => {
  const ST = [['フェッチ', ['PC', '命令メモリ'], 'PCの番地 `0x80000010` から、命令 `0x00852283` を読みます。'], ['デコード', ['デコーダ', 'レジスタ'], '`lw t0, 8(a0)` だとわかりました。a0の値 `0x80001000` を読み、即値8を取り出します。'], ['実行', ['ALU'], 'ALUで `0x80001000 + 8` を計算し、読む番地を求めます。'], ['メモリ', ['データメモリ'], '`0x80001008` 番地の4バイトを読むと、42が入っていました。'], ['書き戻し', ['レジスタ', 'PC'], 't0に42を書き、PCを4進めます。次の命令のフェッチに戻ります。']];
  W.steps(el, 5, i => { const on = n => ST[i][1].includes(n); return { cap: `**${ST[i][0]}**: ${ST[i][2]}`, html: `<svg viewBox="0 0 340 236" role="img" aria-label="CPUの中の流れ。いまは${ST[i][0]}">
    ${wire('M58 50H84', i === 0)}${wire('M166 50H192', i <= 1)}${wire('M233 72V104', i === 1)}${wire('M192 130H150', i === 2)}${wire('M108 156V184', i === 3)}${wire('M150 206H233V156', i === 4)}${wire('M276 50H318V226H20V72', i === 4)}
    ${block(8, 28, 50, 44, 'PC', on('PC'), i === 4 ? '+4' : '…10')}${block(84, 28, 82, 44, '命令メモリ', on('命令メモリ'), i >= 0 ? '00852283' : '')}${block(192, 28, 84, 44, 'デコーダ', on('デコーダ'), i >= 1 ? 'lw' : '')}${block(192, 104, 84, 52, 'レジスタ', on('レジスタ'), i === 4 ? 't0=42' : i >= 1 ? 'a0' : '')}${block(66, 104, 84, 52, 'ALU', on('ALU'), i >= 2 ? '…1008' : '')}${block(60, 184, 90, 44, 'データメモリ', on('データメモリ'), i >= 3 ? '42' : '')}</svg>` }; });
});

W.def('stack', el => {
  const code = ['main:  li   a0, 3', '       call f', '       (続き)', 'f:     addi sp, sp, -16', '       sw   ra, 12(sp)', '       sw   s0, 8(sp)', '       (仕事をする)', '       lw   s0, 8(sp)', '       lw   ra, 12(sp)', '       addi sp, sp, 16', '       ret'];
  const T = [[1, 0x100, {}, 'mainがfを呼びます。帰り先の番地がraに入ります。'], [3, 0xf0, {}, '`sp` を16減らして、fのための場所を確保しました。スタックは下へ伸びます。'], [4, 0xf0, { 0xfc: 'ra（mainの続き）' }, 'fの中でほかの関数を呼ぶとraが上書きされるので、先にしまいます。'], [5, 0xf0, { 0xfc: 'ra（mainの続き）', 0xf8: 's0（mainの値）' }, 's0は「呼び出しの前後で変えない」約束のレジスタです。使う前にしまいます。'], [6, 0xf0, { 0xfc: 'ra（mainの続き）', 0xf8: 's0（mainの値）' }, 'raもs0も自由に使って、仕事をします。'], [8, 0xf0, { 0xfc: 'ra（mainの続き）', 0xf8: 's0（mainの値）' }, 'しまった値を、元のレジスタに戻しました。'], [9, 0x100, { 0xfc: '（古い値）', 0xf8: '（古い値）' }, '`sp` を元に戻します。中身は消えませんが、もう誰のものでもない場所です。'], [2, 0x100, { 0xfc: '（古い値）', 0xf8: '（古い値）' }, '`ret` でraの番地へ。mainから見ると、spもs0も呼ぶ前と同じです。']];
  W.steps(el, T.length, i => { const [ln, sp, m, cap] = T[i]; return { cap, html: `<div class="two fold"><ol class="codel">${code.map((c, k) => `<li class="${k === ln ? 'hi' : ''}">${esc(c)}</li>`).join('')}</ol><table class="mem"><tbody>${[0x104, 0x100, 0xfc, 0xf8, 0xf4, 0xf0].map(a => `<tr class="${a === sp ? 'hi' : ''}"><td>0x${a.toString(16)}</td><td>${a >= 0x100 ? '（mainの領域）' : m[a] || '&nbsp;'}${a === sp ? ' ← sp' : ''}</td></tr>`).join('')}</tbody></table></div>` }; });
});

W.def('pipeline', el => {
  const id = W.id(); el.innerHTML = `<label for="${id}">プログラム（1行に1命令）</label><textarea id="${id}" spellcheck="false" autocapitalize="off">lw   t0, 0(a0)
add  t1, t0, a2
sub  t2, t1, a3
beq  t2, zero, next
addi a0, a0, 4</textarea><div class="row"><label class="chk"><input type="checkbox" id="${id}f" checked>フォワーディングする</label><label class="chk"><input type="checkbox" id="${id}b">分岐が成立する</label></div><div class="scroll"><table class="pipe"></table></div><p role="status"></p>`;
  const ta = el.querySelector('textarea'), tb = el.querySelector('.pipe'), p = el.lastChild, [fw, br] = el.querySelectorAll('input');
  const parse = l => { const t = l.replace(/#.*/, '').replace(/^\s*[\w.]+:/, '').trim(); if (!t) return null; const [op, ...r] = t.split(/[\s,()]+/).filter(Boolean), rs = r.filter(x => x in RV.REG); if (/^l[bhw]u?$/.test(op)) return { t, k: 'load', d: rs[0], s: rs.slice(1) }; if (/^s[bhw]$/.test(op)) return { t, k: 'store', s: rs }; if (/^b/.test(op)) return { t, k: 'branch', s: rs }; if (/^(j|jal|call|jr|ret|jalr)$/.test(op)) return { t, k: 'jump', d: op === 'call' ? 'ra' : op === 'jal' && rs.length ? rs[0] : null, s: op === 'ret' ? ['ra'] : op === 'jr' ? rs : [] }; return { t, k: 'alu', d: rs[0], s: rs.slice(1) }; };
  const draw = () => {
    const P = ta.value.split('\n').map(parse).filter(Boolean).slice(0, 12); if (!P.length) { tb.innerHTML = ''; p.textContent = '命令を書いてください。'; return; } let wait = 0, lost = 0;
    P.forEach((x, i) => { const y = P[i - 1], tk = y && (y.k === 'jump' || y.k === 'branch' && br.checked); x.IF = !y ? 1 : tk ? y.EX + 1 : y.ID; if (tk) lost += 2; x.ID = Math.max(x.IF + 1, y && !tk ? y.EX : 0); x.EX = x.ID + 1; for (let j = 0; j < i; j++) { const z = P[j]; if (z.d && z.d !== 'zero' && x.s.includes(z.d) && !P.slice(j + 1, i).some(q => q.d === z.d)) x.EX = Math.max(x.EX, z.EX + (fw.checked ? (z.k === 'load' ? 2 : 1) : 3)); } wait += x.EX - x.ID - 1; });
    const N = P[P.length - 1].EX + 2; tb.innerHTML = `<tr><td></td>${Array.from({ length: N }, (_, c) => `<th>${c + 1}</th>`).join('')}</tr>` + P.map(x => `<tr><td>${esc(x.t)}</td>${Array.from({ length: N }, (_, c) => { c++; const s = c === x.IF ? 'IF' : c > x.IF && c < x.ID ? '待' : c === x.ID ? 'ID' : c > x.ID && c < x.EX ? '待' : c === x.EX ? 'EX' : c === x.EX + 1 ? 'ME' : c === x.EX + 2 ? 'WB' : ''; return `<td class="${s === '待' ? 'wt' : s}">${s}</td>`; }).join('')}</tr>`).join('');
    p.innerHTML = `${P.length}命令で <b class="num">${N}</b> クロック。理想は${P.length + 4}クロックです。${wait ? `データ待ちで${wait}クロック` : ''}${wait && lost ? '、' : ''}${lost ? `分岐で${lost}クロック` : ''}${wait || lost ? '損しました。' : '待ちはありません。'}`;
  }; el.addEventListener('input', draw); draw();
});

W.def('cache', el => {
  let addr = 0x4c, tags = [null, null, null, null], hit = 0, miss = 0, msg = '番地を選んで「読む」を押してください。もう一度同じ行を読むと、ヒットします。', last = -1; const id = W.id();
  el.innerHTML = `<p>1ライン16バイト、4ラインの小さなキャッシュです。番地は8ビットとします。</p><label class="f" for="${id}">番地 <input type="range" id="${id}" min="0" max="255" step="4" value="${addr}"></label><div data-s></div><div class="row"><button type="button" class="btn small" data-r>読む</button><button type="button" class="btn quiet small" data-q="seq">0番地から順に16回</button><button type="button" class="btn quiet small" data-q="fight">衝突する2つを交互に</button><button type="button" class="btn quiet small" data-q="clr">空にする</button></div><table class="tbl num"><thead><tr><th>番号</th><th>タグ</th><th>入っている番地</th></tr></thead><tbody></tbody></table><p class="cap" role="status"></p>`;
  const [r, s, tb, p] = [el.querySelector('input'), el.querySelector('[data-s]'), el.querySelector('tbody'), el.lastChild];
  const read = a => { const i = a >> 4 & 3, t = a >> 6; last = i; if (tags[i] === t) { hit++; return true; } tags[i] = t; miss++; return false; };
  const draw = () => { const b = addr.toString(2).padStart(8, '0'); s.innerHTML = `<div class="fields" style="max-width:360px"><span class="f-rs2" style="flex:2">${b.slice(0, 2)}<small>タグ ${addr >> 6}</small></span><span class="f-rd" style="flex:2">${b.slice(2, 4)}<small>番号 ${addr >> 4 & 3}</small></span><span class="f-op" style="flex:4">${b.slice(4)}<small>位置 ${addr & 15}</small></span></div><p style="margin-top:6px">${addr}番地 = <span class="num">0x${addr.toString(16).padStart(2, '0')}</span></p>`; tb.innerHTML = tags.map((t, i) => `<tr class="${i === last ? 'hi' : ''}"><td>${i}</td><td>${t ?? 'なし'}</td><td>${t === null ? '' : `${t * 64 + i * 16}〜${t * 64 + i * 16 + 15}`}</td></tr>`).join(''); p.innerHTML = `${msg}${hit + miss ? ` 合計: ヒット${hit}回、ミス${miss}回。` : ''}`; };
  r.addEventListener('input', () => { addr = +r.value; draw(); });
  el.addEventListener('click', e => { const d = e.target.dataset; if ('r' in d) msg = read(addr) ? 'ヒット。タグが一致しました。' : 'ミス。メモリから16バイトまとめて読み込みました。'; else if (d.q === 'seq') { for (let i = 0; i < 16; i++) read(i * 4); msg = '4バイトずつ読むと、1ラインにつき最初の1回だけがミスです。'; } else if (d.q === 'fight') { for (let i = 0; i < 8; i++) read(i & 1 ? 0x50 : 0x10); msg = '16番地と80番地は、同じ1番のラインを取り合います。ほかが空いていても、毎回ミスします。'; } else if (d.q === 'clr') { tags = [null, null, null, null]; hit = miss = 0; last = -1; msg = '空にしました。'; } else return; draw(); }); draw();
});

W.def('uart', el => {
  const id = W.id(); el.innerHTML = `<label class="f" for="${id}">送る文字 <input type="text" id="${id}" maxlength="1" value="K" style="flex:none;width:64px;text-align:center"></label><div></div><p role="status"></p>`; const inp = el.querySelector('input'), svg = el.children[1], p = el.children[2];
  const draw = () => { const c = (inp.value || 'K').charCodeAt(0) & 255, bits = [1, 0, ...Array.from({ length: 8 }, (_, i) => c >> i & 1), 1, 1], cw = 28; let d = ''; bits.forEach((b, i) => d += `${i ? 'L' : 'M'}${2 + i * cw} ${b ? 24 : 62}H${2 + (i + 1) * cw}`);
    svg.innerHTML = `<svg viewBox="0 0 340 112" role="img" aria-label="文字を送る波形">${bits.map((b, i) => i && i < 11 ? `<path d="M${2 + i * cw} 14V74" stroke="var(--off)" stroke-dasharray="2 4"/>` + text(16 + i * cw, 90, i === 1 ? '始' : i === 10 ? '終' : b, { m: 1, b: i > 1 && i < 10 }) : '').join('')}<path d="M${2 + 11 * cw} 14V74" stroke="var(--off)" stroke-dasharray="2 4"/><path d="${d}" fill="none" stroke="var(--on)" stroke-width="3"/>${text(2 + 6 * cw, 108, '下の桁から8ビット', { s: 13 })}</svg>`;
    p.innerHTML = `「${esc(String.fromCharCode(c))}」の番号は ${c} = <span class="num">${c.toString(2).padStart(8, '0')}</span>。下の桁から順に送るので、波形では左右が逆に見えます。`; };
  inp.addEventListener('input', draw); draw();
});
})();
