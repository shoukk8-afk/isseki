// レッスンのテキスト（content/*.md）を読み取る。書式は README.md を参照。
(function (root) {
'use strict';
function parseLesson(text) {
  const L = { hints: [], quiz: [], deep: [], use: [] }; let cur = null, buf = [];
  const flush = () => {
    if (!cur) return; const [k, arg] = cur, body = buf.join('\n').replace(/^\n+|\n+$/g, '');
    if (k === 'hint') L.hints.push(body); else if (k === 'deep') L.deep.push({ title: arg, body }); else if (k === 'quiz') L.quiz.push(parseQuiz(body)); else L[k] = body + (['starter', 'solution', 'tests', 'driver', 'lib', 'demo'].includes(k) ? '\n' : '');
    // @@code は、<<< と === の間が出発点、=== と >>> の間が模範解答
    if (k === 'code') { let st = 0; const a = [], b = []; for (const l of body.split('\n')) { if (l === '<<<') st = 1; else if (l === '===' && st === 1) st = 2; else if (l === '>>>' && st === 2) st = 0; else { if (st !== 2) a.push(l); if (st !== 1) b.push(l); } } L.starter = a.join('\n') + '\n'; L.solution = b.join('\n') + '\n'; }
  };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^@@(\w+)(?:\s+(.*))?$/.exec(line);
    if (!m) { buf.push(line); continue; }
    flush(); cur = null; buf = [];
    if (['body', 'task', 'code', 'starter', 'solution', 'tests', 'driver', 'lib', 'demo', 'hint', 'quiz', 'deep'].includes(m[1])) cur = [m[1], m[2]];
    else if (m[1] === 'use') L.use = m[2].split(/\s+/); else L[m[1]] = m[2] ?? '';
  }
  flush(); return L;
}
function parseQuiz(s) {
  const q = { q: '', opts: [], why: '' };
  for (const l of s.split('\n')) { const m = /^- \[( |x)\] (.*)$/.exec(l); if (m) q.opts.push({ t: m[2], ok: m[1] === 'x' }); else if (/^> /.test(l)) q.why += l.slice(2) + ' '; else if (l.trim()) q.q += l; }
  return q;
}
// アセンブリと Verilog と C のテスト: 「== 名前」で区切り、指示行を並べる。「---」の後ろはドライバのアセンブリ
function parseCases(s) {
  const out = []; let c = null, drv = false;
  for (const l of s.split('\n')) {
    if (/^== /.test(l)) { c = { name: l.slice(3), cmds: [], driver: '' }; out.push(c); drv = false; } else if (!c) continue;
    else if (!drv && l.trim() === '---') drv = true; else if (drv) c.driver += l + '\n'; else if (l.trim()) { const m = /^(\S+)\s*(.*)$/.exec(l.trim()); c.cmds.push([m[1], m[2]]); }
  }
  return out;
}
const num = s => { const n = Number(s.trim()); if (Number.isNaN(n)) throw new Error('テストの数値が読めません: ' + s); return n; };
const hostEcall = m => { // 練習用: 番号は RISC-V シミュレータ RARS と同じ
  const n = m.x[17], a = m.x[10], w = s => m.bytesOut.push(...new TextEncoder().encode(s));
  if (n === 1) w(String(a)); else if (n === 11) m.bytesOut.push(a & 255); else if (n === 34) w('0x' + (a >>> 0).toString(16).padStart(8, '0'));
  else if (n === 4) { let p = a; for (let i = 0; i < 10000; i++) { const c = m.load(p++, 1, false); if (!c) break; m.bytesOut.push(c); } }
  else if (n === 93 || n === 10) { m.halted = true; m.exitCode = n === 10 ? 0 : a; } else { m.halted = true; m.error = `ecall の番号 a7=${n} は使えません（1:整数 4:文字列 11:文字 34:16進 93:終了）`; }
};
function runAsmCase(RV, src, c) {
  const get = k => c.cmds.filter(x => x[0] === k).map(x => x[1]);
  const p = RV.assemble(src + '\n.text\n' + c.driver);
  const m = new RV.Machine(p, { input: get('input')[0] ? JSON.parse(get('input')[0]) : '', ecall: hostEcall });
  const max = num(get('max')[0] ?? '2000000'); m.run(max);
  const bad = msg => ({ name: c.name, ok: false, msg, m });
  if (m.error) return bad(m.error);
  if (!m.halted && !get('nohalt').length) return bad(`${max.toLocaleString()} 命令実行しても終わりませんでした。ループの条件や ret の書き忘れを確認してください`);
  const sym = s => { const x = /^([\w.$]+)(?:\+(\d+))?$/.exec(s); const b = /^0x/.test(x[1]) ? num(x[1]) : p.symbols[x[1]]; if (b === undefined) throw new Error('ラベルがありません: ' + x[1]); return b + Number(x[2] || 0); };
  for (const [k, v] of c.cmds) {
    if (k === 'reg') { const [r, w] = v.split(/\s+/), g = m.x[RV.REG[r]]; if (g !== (num(w) | 0)) return bad(`${r} は ${w} のはずですが ${/^0x/.test(w) ? '0x' + (g >>> 0).toString(16) : g} になりました`); }
    else if (k === 'uart') { const w = JSON.parse(v); if (m.out !== w) return bad(`出力は ${JSON.stringify(w)} のはずですが ${JSON.stringify(m.out.slice(0, 120))} になりました`); }
    else if (k === 'contains') { const w = JSON.parse(v); if (!m.out.includes(w)) return bad(`出力に ${JSON.stringify(w)} が含まれていません（実際の出力: ${JSON.stringify(m.out.slice(0, 120))}）`); }
    else if (k === 'exit') { if (m.exitCode !== num(v)) return bad(`終了コードは ${v} のはずですが ${m.exitCode} になりました`); }
    else if (k === 'word') { const [a, w] = v.split(/\s+/), g = m.dv.getInt32(sym(a) - RV.MAP.RAM, true); if (g !== (num(w) | 0)) return bad(`メモリ ${a} は ${w} のはずですが ${g} になりました`); }
    else if (k === 'fb') { const [x, y, w] = v.split(/\s+/), g = m.fb[+y * RV.MAP.W + +x]; if (g !== num(w)) return bad(`画面の (${x}, ${y}) は ${w} のはずですが 0x${g.toString(16).padStart(6, '0')} になりました`); }
    else if (k === 'mintraps') { if (m.trapCount < num(v)) return bad(`トラップが ${v} 回以上起きるはずですが ${m.trapCount} 回でした`); }
  }
  return { name: c.name, ok: true, msg: '', m };
}
function runVlogCase(VL, src, c) {
  const s = VL.compile(src), bad = msg => ({ name: c.name, ok: false, msg, s }); const last = {};
  for (const [k, v] of c.cmds) {
    const kv = () => v.split(/\s+/).filter(Boolean).map(t => { const i = t.indexOf('='); return [t.slice(0, i), t.slice(i + 1)]; });
    if (k === 'need') { for (const n of v.split(/\s+/)) if (!s.has(n)) return bad(`信号 ${n} がありません`); }
    else if (k === 'set') { const o = {}; for (const [n, x] of kv()) { if (!s.has(n)) return bad(`入力 ${n} がありません。ポートの名前を確認してください`); o[n] = last[n] = num(x) < 0 ? num(x) + 2 ** 32 : num(x); } s.set(o); }
    else if (k === 'tick') s.tick(num(v || '1'));
    else if (k === 'expect') { for (const [n, x] of kv()) { if (!s.has(n)) return bad(`出力 ${n} がありません。ポートの名前を確認してください`); const w = num(x) < 0 ? num(x) + 2 ** 32 : num(x), g = s.get(n); if (g !== w) { const h = z => w > 255 || g > 255 ? '0x' + z.toString(16) : String(z); return bad(`${n} は ${h(w)} のはずですが ${h(g)} になりました（入力: ${Object.entries(last).filter(([q]) => !q.includes('[')).map(([a, b]) => a + '=' + (b > 4096 ? '0x' + b.toString(16) : b)).join(', ') || 'なし'}）`); } } }
  }
  return { name: c.name, ok: true, msg: '', s };
}
const api = { parseLesson, parseCases, runAsmCase, runVlogCase, hostEcall };
if (typeof module !== 'undefined') module.exports = api; else root.LS = api;
})(typeof self !== 'undefined' ? self : this);
