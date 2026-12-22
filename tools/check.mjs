// 全レッスンの検証: 模範解答が全テストに通り、出発点のコードは通らないことを確かめる。
// 使い方: node tools/check.mjs [レッスンid ...]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { createPy } from '../py/core.mjs';
const require = createRequire(import.meta.url), dir = path.resolve(import.meta.dirname, '..');
const C = require('../js/course.js'), LS = require('../js/lesson.js'), RV = require('../js/rv32.js'), VL = require('../js/vlog.js');
const only = process.argv.slice(2).filter(a => a[0] !== '-'), verbose = process.argv.includes('-v');
// 1 レッスン 1 プロセスで並列に走らせる。無限ループは 60 秒で打ち切る
if (only.length !== 1) {
  const { spawn } = await import('node:child_process'), os = await import('node:os');
  const ids = only.length ? only : C.LESSONS.map(l => l.id), out = {}; let next = 0, bad = 0;
  await Promise.all(Array.from({ length: Math.max(2, os.cpus().length - 1) }, async () => {
    while (next < ids.length) {
      const id = ids[next++]; let o = '';
      const code = await new Promise(r => { const p = spawn(process.execPath, [import.meta.filename, id, ...(verbose ? ['-v'] : [])], { timeout: 60000 }); p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('close', r); });
      if (code) { bad++; o += code === null ? `   ! ${id}: 60秒で打ち切り\n` : ''; } out[id] = o.replace(/(すべて合格|\d+ 件の問題)\n$/, '');
    }
  }));
  for (const id of ids) process.stdout.write(out[id]);
  console.log(bad ? `${bad} レッスンに問題あり` : 'すべて合格'); process.exit(bad ? 1 : 0);
}
const support = Object.fromEntries(['harness.py', 'screen.py', 'machine.py'].filter(f => fs.existsSync(dir + '/py/' + f + '.txt')).map(f => [f, fs.readFileSync(dir + '/py/' + f + '.txt', 'utf8')]));
const load = id => { const f = `${dir}/content/${id}.md`; return fs.existsSync(f) ? LS.parseLesson(fs.readFileSync(f, 'utf8')) : null; };
const all = Object.fromEntries(C.LESSONS.map(l => [l.id, load(l.id)])); let fail = 0;
const files = n => Object.fromEntries(C.LESSONS.filter(l => l.n < n && all[l.id]?.solution).map(l => [l.file, all[l.id].solution]));
async function pyRun(l, code, kind, tests) {
  const r = []; let out = '', shows = 0, emit = null; const t = Date.now();
  const py = await createPy({ support, onOut: s => out += s, onResult: (n, ok, m) => r.push({ name: n, ok, msg: m }), onShow: () => shows++, onEmit: s => emit = s });
  py.write(files(l.n)); const error = kind === 'run' ? py.run(l.file, code) : kind === 'exec' ? py.exec(code) : py.test(l.file, code, tests);
  return { r, out, error, shows, emit, ms: Date.now() - t };
}
const linked = (L, code) => L.use.map(f => all[C.byFile[f].id].solution).join('\n') + '\n' + code + '\n' + (L.lib || '');
export async function compileC(l, code) { const x = await pyRun(l, `import host\nfrom codegen import compile_c\nhost.emit(compile_c(${JSON.stringify(code)}))`, 'exec'); if (x.error) throw new Error(x.error); return x.emit; }
async function grade(l, L, code) {
  if (l.lang === 'py') { const x = await pyRun(l, code, 'test', L.tests); return { ...x, r: x.error ? [...x.r, { name: '読み込み', ok: false, msg: x.error }] : x.r }; }
  try {
    if (l.lang === 'asm') return { r: LS.parseCases(L.tests).map(c => LS.runAsmCase(RV, linked(L, code), c)) };
    if (l.lang === 'v') return { r: LS.parseCases(L.tests).map(c => LS.runVlogCase(VL, code, c)) };
    if (l.lang === 'c') { const s = await compileC(l, code); return { r: LS.parseCases(L.tests).map(c => LS.runAsmCase(RV, linked(L, s), c)) }; }
  } catch (e) { return { r: [{ name: '読み込み', ok: false, msg: (e.line ? e.line + '行目: ' : '') + e.message }] }; }
}
for (const l of C.LESSONS) {
  if (only.length && !only.includes(l.id)) continue; const L = all[l.id]; if (!L) { console.log(`-- ${l.n} ${l.id}: 本文なし`); continue; }
  const miss = ['goal', 'body', 'task', 'starter', 'solution', 'tests'].filter(k => !L[k]); const probs = miss.map(k => `@@${k} がない`);
  if (!L.hints.length) probs.push('hint がない'); for (const q of L.quiz) if (q.opts.filter(o => o.ok).length !== 1 || !q.why || !q.q) probs.push('quiz が不正: ' + q.q);
  if (!miss.length) {
    const s = await grade(l, L, L.solution), bad = s.r.filter(x => !x.ok); if (bad.length || !s.r.length) probs.push('模範解答が不合格: ' + bad.map(x => `[${x.name}] ${x.msg}`).join(' / '));
    const t = await grade(l, L, L.starter), g = t.r.filter(x => x.ok).length; if (g === t.r.length) probs.push('出発点のコードが合格してしまう');
    let info = `テスト${s.r.length}件 出発点は${g}件合格` + (s.ms ? ` ${s.ms}ms` : '');
    if (l.lang === 'py') { const a = await pyRun(l, L.solution, 'run'), b = await pyRun(l, L.starter, 'run'); if (a.error) probs.push('模範解答の実行エラー: ' + a.error); if (b.error && verbose) info += ' [出発点の実行: ' + b.error.split('\n').pop() + ']'; if (!a.out && !a.shows) probs.push('実行しても何も表示されない'); info += ` 実行${a.ms}ms 画面${a.shows}`; if (verbose) console.log(a.out.slice(0, 1500)); }
    else if (l.lang === 'asm' || l.lang === 'c') { if (!L.driver) probs.push('driver がない'); else { const src = l.lang === 'c' ? await compileC(l, L.solution) : L.solution; const d = LS.runAsmCase(RV, linked(L, src), LS.parseCases('== run\n' + (L.driver.includes('\n---\n') || L.driver.startsWith('---') ? L.driver : '---\n' + L.driver))[0]); if (!d.ok) probs.push('driver 実行エラー: ' + d.msg); info += ` 出力${JSON.stringify(d.m?.out.slice(0, verbose ? 2000 : 60))}`; } }
    if (verbose) for (const x of t.r) console.log(`   出発点 ${x.ok ? '○' : '×'} ${x.name}: ${x.msg.slice(0, 200)}`);
    console.log(`${probs.length ? 'NG' : 'ok'} ${l.n} ${l.id}: ${info}`);
  }
  const chars = (L.body || '').length + (L.task || '').length + L.deep.reduce((s, d) => s + d.body.length, 0); if (verbose) console.log('   文字数', chars);
  for (const p of probs) { fail++; console.log('   ! ' + p); }
}
console.log(fail ? `${fail} 件の問題` : 'すべて合格'); process.exit(fail ? 1 : 0);
