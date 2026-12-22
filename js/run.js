// 学習者のコードを動かす。Python は Web Worker の MicroPython、アセンブリと Verilog はこのページのシミュレータ、
// C は学習者のコンパイラ（Python）で翻訳してからシミュレータで動かす。
(function () {
'use strict';
const C = window.COURSE, LS = window.LS, RV = window.RV, VL = window.VL, texts = {}, lessons = {};
const text = p => texts[p] ||= fetch(p).then(r => { if (!r.ok) throw new Error(p + ' を読めません'); return r.text(); }).catch(e => { delete texts[p]; throw e; });
const lesson = id => lessons[id] ||= text(`content/${id}.md`).then(LS.parseLesson).catch(e => { delete lessons[id]; throw e; });
const support = async () => Object.fromEntries(await Promise.all(['harness.py', 'screen.py', 'machine.py'].map(async f => [f, await text('py/' + f + '.txt')])));
// n 番より前の部品を集める。合格した部品は学習者のもの、まだのものは用意してある標準のもの
async function parts(n, std) {
  const ls = C.LESSONS.filter(l => l.n < n), out = {};
  await Promise.all(ls.map(async l => { const mine = !std && window.STORE.get(l.id).pass; out[l.file] = { code: mine || (await lesson(l.id)).solution, own: !!mine, l }; }));
  return out;
}
const codes = ps => Object.fromEntries(Object.entries(ps).map(([f, p]) => [f, p.code]));

function worker(msg, h = {}) {
  let w = new Worker('py/worker.js', { type: 'module' }), over = false;
  const end = error => { if (over) return; over = true; w.terminate(); clearTimeout(t); h.done?.(error); };
  let t = 0; const limit = msg.limit ?? 20000;
  if (limit) t = setTimeout(() => end(`${limit / 1000}秒たっても終わらないので止めました。無限ループになっていませんか`), limit);
  w.onmessage = ({ data: m }) => { if (over) return; if (m.kind === 'done') end(m.error); else h[m.kind]?.(m); };
  w.onerror = e => end('Python を起動できませんでした。' + (e.message || ''));
  support().then(s => { if (!over) w.postMessage({ ...msg, support: s }); }, e => end(e.message));
  return { stop: () => end('止めました'), key: s => w.postMessage({ kind: 'key', text: s }) };
}
const py = (kind, name, code, tests, ps, h) => worker({ kind, name, code, tests, files: codes(ps) }, h);
function compileC(code, ps) {
  return new Promise((ok, ng) => { let asm = null; worker({ kind: 'run', name: '_cc.py', files: codes(ps), code: `import host\nfrom codegen import compile_c\nhost.emit(compile_c(${pyStr(code)}))\n` }, { emit: m => asm = m.text, done: e => e || asm === null ? ng(new Error(e || 'コンパイラが何も出力しませんでした')) : ok(asm) }); });
}
const pyStr = s => '"' + s.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r') + '"';

// アセンブリの部品をつなぎ、行番号から元のファイルに戻れるようにする
function link(pieces) {
  let src = '', at = 1; const map = [];
  for (const [name, code] of pieces) { const s = code.endsWith('\n') ? code : code + '\n'; const n = s.split('\n').length - 1; map.push({ name, from: at, to: at + n - 1, lines: s.split('\n') }); src += s; at += n; }
  return { src, where: line => { const p = map.find(p => line >= p.from && line <= p.to); return p ? { name: p.name, line: line - p.from + 1, text: p.lines[line - p.from] } : null; } };
}
const driverOf = s => { if (!s) return { cmds: [], code: '' }; const c = LS.parseCases('== run\n' + (/^---\n|\n---\n/.test(s) ? s : '---\n' + s))[0]; return { cmds: c.cmds, code: c.driver }; };

class AsmRun { // 少しずつ実行して、画面を固めない
  constructor(pieces, cmds, h) {
    this.h = h; const get = k => cmds.find(c => c[0] === k)?.[1]; this.linked = link(pieces);
    try { this.prog = RV.assemble(this.linked.src); } catch (e) { e.where = e.line && this.linked.where(e.line); throw e; }
    this.max = Number(get('max') ?? 20000000); this.nohalt = cmds.some(c => c[0] === 'nohalt');
    this.input = get('input') ? JSON.parse(get('input')) : ''; this.reset();
  }
  reset() { this.m = new RV.Machine(this.prog, { input: this.input, ecall: LS.hostEcall }); this.prev = null; this.stopped = false; }
  where() { const line = this.prog.lineOf.get?.(this.m.pc) ?? this.prog.lineOf[this.m.pc]; return line ? this.linked.where(line) : null; }
  start() { const go = () => { if (this.stopped) return; const t = performance.now(); while (!this.m.halted && this.m.icount < this.max && performance.now() - t < 12) this.m.run(Math.min(20000, this.max - this.m.icount)); const end = this.m.halted || this.m.icount >= this.max; this.h.update(this, end); if (!end) setTimeout(go, 0); }; go(); }
  step(n = 1) { this.prev = this.m.x.slice(); for (let i = 0; i < n && !this.m.halted; i++) this.m.step(); }
  until(f, limit = 200000) { this.prev = this.m.x.slice(); let n = 0; do this.m.step(); while (!this.m.halted && ++n < limit && !f()); return n < limit; }
  stop() { this.stopped = true; }
}
const vdemo = (src, demo) => { // Verilog の入力を順に与え、波形を記録する
  const s = VL.compile(src);
  demo.split('\n').forEach((raw, i) => {
    const l = raw.replace(/#.*/, '').trim(); if (!l) return; const [k, ...r] = l.split(/\s+/), bad = m => { const e = new Error(`入力の${i + 1}行目: ${m}`); e.demo = i + 1; throw e; };
    if (k === 'set') { const o = {}; for (const t of r) { const m = /^([\w[\]]+)=(-?(?:0x[\da-fA-F]+|\d+))$/.exec(t); if (!m) bad(`「${t}」は 名前=数 の形で書いてください`); if (!s.has(m[1])) bad(`入力 ${m[1]} がありません`); const v = Number(m[2]); o[m[1]] = v < 0 ? v + 2 ** 32 : v; } s.set(o); }
    else if (k === 'tick') { const n = Number(r[0] || 1); if (!(n > 0 && n <= 5000)) bad('tick は 1〜5000 で書いてください'); if (!s.has('clk')) bad('tick には clk という入力が必要です'); s.tick(n); }
    else if (k === 'rec') s.rec(); else bad(`「${k}」は使えません（set、tick、rec のどれか）`);
  });
  if (!s.history.length) s.rec(); return s;
};
window.RUN = { text, lesson, parts, codes, worker, py, compileC, link, driverOf, AsmRun, vdemo };
})();
