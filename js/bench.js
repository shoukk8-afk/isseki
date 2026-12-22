// 作業台: エディタ、実行、テスト、1命令ずつの実行、結果の表示
(function () {
'use strict';
const { esc } = window.MD, RUN = window.RUN, LS = window.LS, RV = window.RV, VL = window.VL, C = window.COURSE;
const OKI = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8.5 6 13 14 3.5" fill="none" stroke="var(--ok)" stroke-width="2.6"/></svg>', NGI = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" fill="none" stroke="var(--bad)" stroke-width="2.6"/></svg>';
const HELP = [[/NameError/, '名前の書きまちがいか、定義するより前に使っています。'], [/IndentationError|unexpected indent|unindent/, '行の頭の空白がそろっていません。'], [/SyntaxError/, '文法の誤りです。この行か、1つ上の行の、かっこや「:」を確かめてください。'], [/TypeError/, '型が合わないか、引数の数が違います。'],
  [/IndexError/, 'リストの範囲の外を読もうとしました。'], [/KeyError/, '辞書にない名前で引きました。'], [/recursion/, '関数が自分を呼び続けています。終わる条件を確かめてください。'], [/ImportError|no module/, 'import する名前を確かめてください。'], [/AttributeError/, 'そのオブジェクトにない名前を使っています。'], [/MemoryError/, 'メモリが足りません。リストが際限なく伸びていませんか。'], [/ZeroDivision/, '0で割っています。']];
function pyError(e, file) {
  const at = [...String(e).matchAll(/File "([^"]+)", line (\d+)(?:, in (\S+))?/g)].map(m => ({ f: m[1], line: +m[2], fn: m[3] })), msg = String(e).split('\n').filter(l => !/^\s*File "/.test(l)).join('\n').trim();
  const mine = at.filter(x => x.f === file).pop(), last = at[at.length - 1], w = mine || last, help = HELP.find(h => h[0].test(msg));
  const place = w && !/^_|harness/.test(w.f) ? `\n${w.f} の${w.line}行目${w.fn && w.fn[0] !== '<' ? `、${w.fn} の中` : ''}${mine && last !== mine && !/^_|harness/.test(last.f) ? `（そこから呼ばれた ${last.f} の${last.line}行目で止まりました）` : ''}` : '';
  return { text: msg + place + (help ? '\n' + help[1] : ''), line: mine?.line };
}
function drawRGB(cv, w, h, data) {
  cv.width = w; cv.height = h; cv.style.aspectRatio = w + '/' + h; const im = new ImageData(w, h);
  for (let i = 0, j = 0; i < w * h; i++, j += 3) { im.data[i * 4] = data[j]; im.data[i * 4 + 1] = data[j + 1]; im.data[i * 4 + 2] = data[j + 2]; im.data[i * 4 + 3] = 255; }
  cv.getContext('2d').putImageData(im, 0, 0);
}
function drawFB(cv, fb, W = 128, H = 96) {
  if (cv.width !== W) { cv.width = W; cv.height = H; } const im = new ImageData(W, H);
  for (let i = 0; i < W * H; i++) { const c = fb[i]; im.data[i * 4] = c >> 16 & 255; im.data[i * 4 + 1] = c >> 8 & 255; im.data[i * 4 + 2] = c & 255; im.data[i * 4 + 3] = 255; }
  cv.getContext('2d').putImageData(im, 0, 0);
}
const hex = (n, w = 8) => (n >>> 0).toString(16).padStart(w, '0');
function wave(ports, hist) { // Verilog の波形
  const n = hist.length, cw = Math.max(16, Math.min(34, 620 / n)), left = 74, rh = 34, W = left + n * cw + 8, H = ports.length * rh + 6; let s = '';
  ports.forEach((p, k) => {
    const y = k * rh + 6, hi = y + 4, lo = y + 22; s += `<text x="0" y="${y + 18}" font-size="13">${esc(p.name)}</text>`;
    if (p.w === 1) { let d = ''; hist.forEach((h, i) => { const v = h[p.name] ? hi : lo; d += `${i ? 'L' : 'M'}${left + i * cw} ${v}H${left + (i + 1) * cw}`; }); s += `<path d="${d}" fill="none" stroke="var(--on)" stroke-width="2"/>`; }
    else for (let i = 0, j; i < n; i = j) { j = i + 1; while (j < n && hist[j][p.name] === hist[i][p.name]) j++; const x = left + i * cw, w = (j - i) * cw, t = hist[i][p.name].toString(16), max = Math.floor((w - 6) / 7.6); s += `<rect x="${x}" y="${hi}" width="${w}" height="18" fill="var(--panel)" stroke="var(--off)"/>` + (max > 0 ? `<text x="${x + 4}" y="${y + 18}" font-size="12.5">${t.length > max ? '…' : t}</text>` : ''); }
  });
  return `<div class="wave"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${ports.length}本の信号の波形" font-family="var(--mono)" fill="var(--ink)">${s}</svg></div><p class="st" style="font-size:13px;color:var(--ink2)">左から右へ時間が進みます。複数ビットの値は16進数です。</p>`;
}

class Bench {
  constructor(host, cfg) {
    this.c = cfg; this.host = host; host.classList.add('bench'); const L = cfg, p = this.p = 'b-' + cfg.key;
    const isAsm = L.lang === 'asm' || L.lang === 'c', d = this.drv = isAsm ? RUN.driverOf(L.driver) : { cmds: [], code: '' }, inp = d.cmds.find(c => c[0] === 'input')?.[1];
    this.docs = [['given', L.lang === 'v' ? '入力の波形' : L.lang === 'c' ? '起動コード' : '動かすコード', L.lang === 'v' ? L.demo : L.lang === 'c' ? L.lib : d.code, L.lang === 'v' ? '' : 'asm'], ['tests', 'テストの中身', L.tests, L.lang === 'py' ? 'py' : 'asm']].filter(x => x[2]?.trim());
    const editDemo = L.lab && L.lang === 'v'; this.docs = this.docs.filter(x => !(editDemo && x[0] === 'given'));
    host.innerHTML = `<div class="tabs" role="tablist"><button role="tab" aria-selected="true" data-t="code" class="file">${esc(L.file)}</button>${editDemo ? '<button role="tab" aria-selected="false" data-t="demo">入力の波形</button>' : ''}${this.docs.map(x => `<button role="tab" aria-selected="false" data-t="${x[0]}">${x[1]}</button>`).join('')}<span class="sp"></span><button data-a="copy">コードをコピー</button><button data-a="reset">最初に戻す</button></div>
      <div class="pane" data-p="code" style="display:contents"></div><div class="pane" data-p="demo" style="display:contents" hidden></div>${this.docs.map(x => `<div class="pane" data-p="${x[0]}" style="display:contents" hidden></div>`).join('')}
      <div class="acts">${L.tests ? '<button class="btn" data-a="test">テストする</button>' : ''}<button class="btn${L.tests ? ' quiet' : ''}" data-a="run">実行</button>${isAsm && L.lang === 'asm' ? '<button class="btn quiet" data-a="step">1命令ずつ</button>' : ''}<button class="btn quiet" data-a="stop" hidden>止める</button>${isAsm && (inp || L.lab) ? `<label class="st" for="${p}-in">キー入力</label><input type="text" id="${p}-in" class="mono" style="flex:1 1 130px;max-width:300px" value="${esc(inp ? inp.slice(1, -1) : '')}" title="\\n は Enter キー">` : ''}<span class="st" role="status"></span></div>
      <div class="out" tabindex="0" aria-label="結果"><p class="empty">${L.tests ? '「テストする」で採点、「実行」で動きを見ます。Ctrl+Enter でもテストできます。' : '「実行」で動かします。Ctrl+Enter でも動きます。'}</p></div>
      ${L.lab && !isAsm ? '' : '<details class="use"><summary>このコードが使う部品</summary><div></div></details>'}`;
    const q = s => host.querySelector(s); this.q = q; this.out = q('.out'); this.st = q('.acts span.st');
    const pane = t => [...host.querySelectorAll('.pane')].find(x => x.dataset.p === t);
    this.ed = new window.Editor(pane('code'), { lang: L.lang, value: L.code, id: p + '-code', label: `${L.file} のコード`, onInput: v => { L.onCode?.(v); this.showUse(); }, onTest: () => L.tests ? this.test() : this.run(), onRun: () => this.run() });
    if (editDemo) this.dem = new window.Editor(pane('demo'), { lang: '', value: L.demo, id: p + '-demo', label: '入力の波形', onInput: v => L.onDemo?.(v), onTest: () => this.run(), onRun: () => this.run() });
    for (const x of this.docs) this['doc_' + x[0]] = { x, el: pane(x[0]) };
    host.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) this.tab(b.dataset.t); else if (b.dataset.a) this[{ copy: 'copy', reset: 'reset', test: 'test', run: 'run', step: 'step', stop: 'stop' }[b.dataset.a]]?.(b); else if (b.dataset.s) this.doStep(b.dataset.s); });
    q('.tabs').addEventListener('keydown', e => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const ts = [...host.querySelectorAll('[role=tab]')], i = ts.indexOf(document.activeElement); if (i < 0) return; const n = ts[(i + (e.key === 'ArrowRight' ? 1 : ts.length - 1)) % ts.length]; n.focus(); this.tab(n.dataset.t); });
    this.showUse();
  }
  tab(t) {
    for (const b of this.host.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', b.dataset.t === t);
    for (const p of this.host.querySelectorAll('.pane')) p.hidden = p.dataset.p !== t;
    const d = this['doc_' + t]; if (d && !d.ed) d.ed = new window.Editor(d.el, { lang: d.x[3], value: d.x[2], readOnly: true, id: this.p + '-' + t, label: d.x[1] + '（読むだけ）' });
    if (t === 'code') this.ed.draw();
  }
  async copy() { try { await navigator.clipboard.writeText(this.ed.value); window.APP.toast(`${this.c.file} をコピーしました`); } catch { window.APP.toast('コピーできませんでした。コードを選んでコピーしてください'); } }
  reset(b) { // 2 回押して確定
    if (b.dataset.sure) { this.ed.value = this.c.starter; this.c.onCode?.(this.c.starter); this.showUse(); b.textContent = '最初に戻す'; delete b.dataset.sure; this.tab('code'); window.APP.toast('最初のコードに戻しました'); return; }
    b.dataset.sure = 1; b.textContent = 'もう一度押すと消えます'; setTimeout(() => { if (b.isConnected && b.dataset.sure) { delete b.dataset.sure; b.textContent = '最初に戻す'; } }, 4000);
  }
  busy(on, msg = '') { this.st.textContent = msg; for (const a of ['test', 'run', 'step']) { const b = this.q(`[data-a=${a}]`); if (b) b.disabled = on; } this.q('[data-a=stop]').hidden = !on; }
  stop() { this.job?.stop?.(); this.job = null; this.busy(false, '止めました'); }
  html(h) { this.out.innerHTML = h; this.out.scrollTop = 0; }
  fail(text, line) { this.out.querySelector('.err')?.remove(); const d = document.createElement('div'); d.className = 'err'; d.textContent = text; this.out.prepend(d); if (line) { this.tab('code'); this.ed.setMarks([{ line }], true); } }
  async getParts() { return RUN.parts(this.c.n, this.c.isStd?.()); }
  async showUse() {
    const box = this.q('.use div'); if (!box) return; const src = this.ed.value, L = this.c;
    const names = L.lang === 'py' ? [...new Set([...src.matchAll(/^\s*(?:from|import)\s+(\w+)/gm)].map(m => m[1] + '.py'))].filter(f => C.byFile[f]) : [...(L.use || []), ...(L.lang === 'c' ? ['lexer.py', 'parser.py', 'codegen.py'] : [])];
    if (!names.length) { this.q('.use').hidden = true; return; } this.q('.use').hidden = false;
    const std = L.isStd?.(), key = names.join() + std; if (key === this.useKey) return; this.useKey = key;
    box.innerHTML = `<ul>${names.map(f => { const l = C.byFile[f], own = !std && window.STORE.get(l.id).pass; return `<li><a class="mono" href="#${l.id}">${f}</a> ${own ? 'あなたの部品' : '標準の部品'}</li>`; }).join('')}</ul>${L.onStd ? `<label><input type="checkbox" id="${this.p}-std" ${std ? 'checked' : ''}>標準の部品だけで動かす（自分の部品が原因か調べるとき）</label>` : ''}`;
    box.querySelector('input')?.addEventListener('change', e => { L.onStd(e.target.checked); this.useKey = null; this.showUse(); });
  }
  clear() { this.ed.setMarks([]); this.steps = null; if (this.c.lang === 'v') this.dem?.setMarks([]); }

  // ---- 実行 ----
  async run() {
    if (this.job) return; this.clear(); const L = this.c, code = this.ed.value; this.job = {}; this.busy(true, '動かしています');
    try {
      if (L.lang === 'py') this.runPy(code, await this.getParts());
      else if (L.lang === 'v') { const s = RUN.vdemo(code, this.dem ? this.dem.value : L.demo || 'rec'); this.html(wave(s.ports, s.history)); this.finish(''); }
      else { const r = await this.build(code); if (!this.job) return; this.html(''); this.runAsm(r); }
    } catch (e) { this.oops(e); }
  }
  finish(msg) { this.job = null; this.busy(false, msg); }
  oops(e) {
    this.finish(''); this.html('');
    const w = e.where, f = this.c.file; let line = w ? (w.name === f ? w.line : 0) : e.line, text = e.message;
    if (e.demo) { this.tab('demo'); this.dem?.setMarks([{ line: e.demo }], true); this.fail(text); return; }
    if (w && w.name !== f) text = `${w.name} の${w.line}行目: ${text}\n${w.text.trim()}`; else if (line) text = `${line}行目: ${text}`;
    if (this.c.lang === 'c') { const m = /(\d+)行目/.exec(e.cc || ''); line = m ? +m[1] : 0; const u = /「([^」]+)」というラベル/.exec(e.message); text = e.cc || (u ? `関数 ${u[1]} がありません。名前を確かめてください` : e.message); }
    this.fail(text, line);
  }
  runPy(code, ps) {
    const L = this.c; this.html('<pre class="con"></pre>'); const con = this.out.firstChild; let size = 0, frames = [], cv = null, timer = 0, t0 = performance.now();
    const play = () => { timer = 0; const f = frames[this.fi]; if (!f) return; drawRGB(cv, f.w, f.h, f.data); if (rng) rng.value = this.fi; if (this.fi < frames.length - 1 && !paused) { this.fi++; timer = setTimeout(play, 42); } }; let rng = null, paused = false; this.fi = 0;
    this.job = RUN.py('run', L.file, code, null, ps, {
      out: m => { if (size > 200000) return; size += m.text.length; con.textContent += m.text; if (size > 200000) con.textContent += '\n（長すぎるので、ここまで）'; },
      show: m => {
        frames.push(m); if (frames.length > 400) frames.shift();
        if (!cv) { cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'プログラムが描いた画面'); this.out.prepend(cv); }
        if (frames.length === 2) { const d = document.createElement('label'); d.className = 'row'; d.innerHTML = `コマ <input type="range" id="${this.p}-fr" min="0" value="0" style="flex:1;max-width:320px;height:44px">`; cv.after(d); rng = d.querySelector('input'); rng.addEventListener('input', () => { paused = true; this.fi = +rng.value; play(); }); }
        if (rng) rng.max = frames.length - 1; if (!timer) play();
      },
      done: e => { if (e) { const x = pyError(e, L.file); this.fail(x.text, x.line); } else if (!con.textContent && !cv) this.html('<p class="empty">最後まで動きました。表示はありません。print で値を見られます。</p>'); this.finish(e ? '' : `${Math.max(1, Math.round(performance.now() - t0))} ミリ秒`); },
    });
  }
  async build(code) { // [名前, ソース] を集めてつなぐ
    const L = this.c, ps = await this.getParts(); let main = code;
    if (L.lang === 'c') { try { main = await RUN.compileC(code, ps); } catch (e) { const m = /CompileError: ([\s\S]*)/.exec(e.message); const x = new Error(e.message); x.cc = m ? m[1].split('\n')[0] : pyError(e.message, '').text; throw x; } }
    const pieces = (L.use || []).map(f => [f, ps[f].code]); pieces.push([L.file, main]); if (L.lib) pieces.push(['起動コード', L.lib]); return pieces;
  }
  cmds() { const i = this.q(`#${this.p}-in`), c = this.drv.cmds.filter(x => x[0] !== 'input'); if (i) c.push(['input', '"' + i.value.replace(/\\(?![nrtb"\\0])/g, '\\\\').replace(/(^|[^\\])"/g, '$1\\"') + '"']); return c; }
  runAsm(pieces) {
    const r = new RUN.AsmRun([...pieces, ['動かすコード', '.text\n' + this.drv.code]], this.cmds(), { update: (r, end) => { this.showAsm(r, end); if (end) this.finish(`${r.m.icount.toLocaleString()} 命令`); } });
    this.job = r; r.start();
  }
  showAsm(r, end) {
    const m = r.m; if (!this.out.querySelector('.con')) this.out.innerHTML = `<canvas hidden role="img" aria-label="画面"></canvas><pre class="con"></pre><div class="regs"></div>`;
    const cv = this.out.querySelector('canvas'); if (m.fbDirty) { cv.hidden = false; drawFB(cv, m.fb); }
    this.out.querySelector('.con').textContent = m.out;
    if (!end) return; if (m.error) { const w = r.where(); this.fail(m.error, w?.name === this.c.file && this.c.lang === 'asm' ? w.line : 0); } else if (!m.halted && !r.nohalt) this.fail(`${r.max.toLocaleString()} 命令で打ち切りました。終わらないループになっていませんか`);
    if (this.c.lang === 'asm') this.out.querySelector('.regs').innerHTML = this.regs(m, null);
    if (!m.out && !m.fbDirty && this.c.lang === 'c') this.out.querySelector('.con').textContent = '（表示はありません）';
  }
  regs(m, prev) { return RV.ABI.map((n, i) => i ? `<div class="${prev && prev[i] !== m.x[i] ? 'ch' : ''}" title="${m.x[i]}"><b>${n}</b><span>${hex(m.x[i])}</span></div>` : `<div><b>pc</b><span>${hex(m.pc)}</span></div>`).join(''); }

  // ---- 1命令ずつ ----
  async step() {
    if (this.job) return; this.clear(); this.busy(true, '組み立てています');
    try { const pieces = await this.build(this.ed.value); this.steps = new RUN.AsmRun([...pieces, ['動かすコード', '.text\n' + this.drv.code]], this.cmds(), {}); this.busy(false, ''); this.toMine(); this.drawStep(); this.out.querySelector('[data-s]')?.focus({ preventScroll: true }); } catch (e) { this.oops(e); }
  }
  toMine() { const s = this.steps, here = () => s.where()?.name === this.c.file; if (!here()) { const save = s.m; s.until(here); if (!here()) { s.reset(); } s.prev = null; void save; } }
  doStep(k) { const s = this.steps; if (!s) return; if (k === 'reset') { s.reset(); this.toMine(); } else if (k === 'mine') { s.step(); this.toMine(); } else if (k === 'end') { this.steps = null; this.ed.setMarks([]); this.html(''); this.job = s; this.busy(true, '動かしています'); s.h.update = (r, end) => { this.showAsm(r, end); if (end) this.finish(`${r.m.icount.toLocaleString()} 命令`); }; s.start(); return; } else s.step(+k); this.drawStep(k); }
  drawStep(k) {
    const s = this.steps, m = s.m, w = s.where(), mine = w?.name === this.c.file, W = m.halted || !w ? 0 : m.load(m.pc, 4, false);
    const btn = (v, t, x = '') => `<button class="btn quiet small" data-s="${v}" ${x}>${t}</button>`, dis = m.halted ? 'disabled' : '';
    this.html(`<div class="row">${btn(1, '1命令進む', dis)}${btn(10, '10命令', dis)}${btn('mine', '自分のコードまで', dis)}${btn('end', '最後まで', dis)}${btn('reset', 'やり直す')}</div>
      <div class="nowline">${m.halted ? (m.error ? esc(m.error) : '終わりました') : w ? `${esc(w.name)} ${w.line}行目   ${window.MD.highlight('asm', w.text.trim())}   <span class="c">${hex(W)}</span>` : 'コードの外です'}</div>
      ${m.out ? `<pre class="con">${esc(m.out)}</pre>` : ''}<canvas ${m.fbDirty ? '' : 'hidden'}></canvas><div class="regs">${this.regs(m, s.prev)}</div>`);
    if (m.fbDirty) drawFB(this.out.querySelector('canvas'), m.fb);
    this.st.textContent = `${m.icount.toLocaleString()} 命令め。色のついたレジスタが変わりました`; if (mine) this.tab('code'); this.ed.setMarks(mine && !m.halted ? [{ line: w.line, kind: 'pc' }] : [], true);
    if (k) this.out.querySelector(`[data-s="${k}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  // ---- テスト ----
  async test() {
    if (this.job) return; this.clear(); const L = this.c, code = this.ed.value, rs = []; this.job = {}; this.busy(true, 'テストしています'); this.html('<ul class="tests"></ul>'); const ul = this.out.firstChild;
    const add = r => { rs.push(r); const li = document.createElement('li'); li.innerHTML = r.ok ? OKI : NGI; const s = document.createElement('span'); s.textContent = r.name; li.append(s); if (!r.ok) { const p = document.createElement('p'); p.textContent = r.msg; li.append(p); } ul.append(li); };
    const done = err => {
      if (err) { const x = typeof err === 'string' ? { text: err } : err; this.finish(''); this.fail(x.text, x.line); return; }
      const good = rs.filter(r => r.ok).length, all = good === rs.length && good > 0; const p = document.createElement('p'); p.className = 'sum ' + (all ? 'good' : 'ng'); p.textContent = all ? `${good}件すべて合格` : `${rs.length}件のうち${good}件合格`; this.out.prepend(p); this.finish('');
      const bad = rs.find(r => !r.ok), m = bad && new RegExp(`（${L.file.replace('.', '\\.')} の (\\d+) 行目`).exec(bad.msg); if (m) this.ed.setMarks([{ line: +m[1] }], true);
      if (all) L.onPass?.(code);
    };
    try {
      if (L.lang === 'py') { this.job = RUN.py('test', L.file, code, L.tests, await this.getParts(), { result: add, done: e => { this.job = null; done(e ? pyError(e, L.file) : null); } }); return; }
      const cases = LS.parseCases(L.tests); let one;
      if (L.lang === 'v') { VL.compile(code); one = c => LS.runVlogCase(VL, code, c); }
      else { const link = RUN.link(await this.build(code)); one = c => { try { return LS.runAsmCase(RV, link.src, c); } catch (e) { e.where = e.line && link.where(e.line); throw e; } }; }
      for (const c of cases) { if (!this.job) return; add(one(c)); await new Promise(r => setTimeout(r, 0)); }
      done();
    } catch (e) { this.oops(e); }
  }
  destroy() { this.job?.stop?.(); this.job = null; }
}
window.Bench = Bench; window.DRAW = { rgb: drawRGB, fb: drawFB, wave, hex };
})();
