// ページの切り替え、レッスン画面、実験室
(function () {
'use strict';
const C = window.COURSE, RUN = window.RUN, STORE = window.STORE, { esc, render, inline, highlight } = window.MD, main = document.getElementById('main');
let leave = null, shown = null, tt = 0;
const toast = s => { const t = document.getElementById('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); };

async function route() {
  const id = location.hash.slice(1) || 'home', l = C.byId[id], page = l || ['home', 'lab', 'machine'].includes(id) ? id : 'home';
  if (page === shown) return; const first = shown === null; shown = page; leave?.(); leave = null;
  for (const a of document.querySelectorAll('[data-nav]')) { const on = a.dataset.nav === (l ? 'home' : page); if (on) a.setAttribute('aria-current', l ? 'true' : 'page'); else a.removeAttribute('aria-current'); }
  try {
    if (l) await lesson(l); else if (page === 'lab') lab(); else if (page === 'machine') leave = window.ROOM.room(main); else leave = window.BOARD.home(main);
  } catch (e) { if (shown !== page) return; main.innerHTML = `<div class="page"><h1>読み込めませんでした</h1><p class="lead">${esc(e.message)}。通信を確かめて、もう一度試してください。</p><p style="margin-top:18px"><button class="btn">もう一度読み込む</button></p></div>`; main.querySelector('button').addEventListener('click', () => { shown = null; route(); }); }
  if (shown !== page) return;
  document.title = l ? `${l.title} | 一石から` : { lab: '実験室 | 一石から', machine: 'マシン室 | 一石から' }[page] || '一石から';
  if (!first) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}

async function lesson(l) {
  const slow = setTimeout(() => { main.innerHTML = '<p class="loading">読み込んでいます</p>'; }, 200); let L; try { L = await RUN.lesson(l.id); } finally { clearTimeout(slow); }
  if (shown !== l.id) return; const st = STORE.get(l.id), prev = C.LESSONS[l.n - 2], next = C.LESSONS[l.n];
  main.innerHTML = `<div class="lhead"><div><div><p class="crumb"><a href="#home">${l.part.name}</a>の${l.part.lessons.indexOf(l) + 1}つめ（全体の${l.n} / ${C.LESSONS.length}）</p><h1>${esc(l.title)}</h1><p class="goal">${inline(L.goal)}</p><p class="meta">${C.LANG[l.lang]}で ${esc(l.file)} を作ります。約${l.min}分</p></div><div data-chip>${window.BOARD.chipOf(l, !!st.done)}</div></div></div>
  <div class="lesson"><article class="read"><div class="prose">${render(L.body)}</div>${L.deep.length ? `<div class="deeps">${L.deep.map(d => `<details class="deep"><summary>${esc(d.title)}</summary><div class="prose">${render(d.body)}</div></details>`).join('')}</div>` : ''}<section class="task"><h2>作る: ${esc(l.file)}</h2><div class="prose">${render(L.task)}</div></section></article>
  <section aria-label="作業台" id="bench"></section>
  <div class="after"><section id="hints"><h2>ヒント</h2><div data-h></div><div class="row"><button class="btn quiet" data-more></button><button class="btn quiet" data-sol aria-expanded="false">模範解答を見る</button></div><div class="sol" hidden style="margin-top:12px"></div></section>
  ${L.quiz.length ? `<section class="quiz"><h2>確かめる</h2>${L.quiz.map((q, i) => `<div data-q="${i}"><p>${inline(q.q)}</p><div class="opts">${q.opts.map((o, j) => `<button class="opt" data-o="${j}">${inline(o.t)}</button>`).join('')}</div><p class="why" role="status" hidden></p></div>`).join('')}</section>` : ''}
  <div data-fin></div><nav class="pager" aria-label="前後のレッスン"><span>${prev ? `前: <a href="#${prev.id}">${esc(prev.title)}</a>` : ''}</span><span>${next ? `次: <a href="#${next.id}">${esc(next.title)}</a>` : ''}</span></nav></div></div>`;
  const $ = s => main.querySelector(s); window.W.mount(main);
  // ヒントは 1 つずつ。開いた数を覚えておく
  let shownHints = st.hints; const hb = $('[data-more]'), drawHints = () => { $('[data-h]').innerHTML = L.hints.slice(0, shownHints).map(h => `<div class="hint">${render(h)}</div>`).join(''); hb.hidden = shownHints >= L.hints.length; hb.textContent = shownHints ? `次のヒントを見る（あと${L.hints.length - shownHints}つ）` : `ヒントを見る（${L.hints.length}つ）`; };
  drawHints(); hb.addEventListener('click', () => { shownHints++; STORE.put(l.id, { hints: shownHints }); drawHints(); });
  const sol = $('.sol'), sb = $('[data-sol]'); sb.addEventListener('click', () => { const open = sol.hidden; sol.hidden = !open; sb.setAttribute('aria-expanded', open); sb.textContent = open ? '模範解答を閉じる' : '模範解答を見る'; if (open && !sol.firstChild) sol.innerHTML = `<pre tabindex="0"><code>${highlight(l.lang, L.solution)}</code></pre>`; });
  // クイズ
  const answer = (box, i, j) => { const q = L.quiz[i], ok = q.opts[j].ok; box.querySelectorAll('.opt').forEach((b, k) => { b.classList.toggle('right', q.opts[k].ok && ok || q.opts[k].ok); b.classList.toggle('wrong', k === j && !ok); b.disabled = true; }); const w = box.querySelector('.why'); w.hidden = false; w.innerHTML = `<strong>${ok ? '正解。' : '残念。'}</strong>${inline(q.why)}`; };
  for (const box of main.querySelectorAll('[data-q]')) { const i = +box.dataset.q; if (st.quiz[i] !== undefined) answer(box, i, st.quiz[i]); box.addEventListener('click', e => { const b = e.target.closest('.opt'); if (!b || b.disabled) return; const j = +b.dataset.o; answer(box, i, j); STORE.put(l.id, { quiz: { ...STORE.get(l.id).quiz, [i]: j } }); }); }
  const fin = drop => { $('[data-fin]').innerHTML = `<section class="fin"><div class="${drop ? 'drop' : ''}">${window.BOARD.chipOf(l, true)}</div><div><h2>${esc(l.file)} を基板に載せました</h2><p>${next ? `これで${STORE.count()}個。合格したこのコードが、これからの部品として使われます。` : STORE.count() === C.LESSONS.length ? '38個すべてがそろいました。あなたのコンピュータの完成です。' : `これで${STORE.count()}個。残りの部品も載せると、全部があなたの作ったものになります。`}</p>${next ? `<a class="btn" href="#${next.id}">次を作る: ${esc(next.title)}</a>` : '<a class="btn" href="#machine">電源を入れる</a>'}</div></section>`; $('[data-chip]').innerHTML = window.BOARD.chipOf(l, true); };
  if (st.done) fin(false);
  const b = new window.Bench($('#bench'), { ...L, key: l.id, lang: l.lang, file: l.file, n: l.n, code: st.code ?? L.starter, isStd: () => STORE.get(l.id).std, onStd: v => STORE.put(l.id, { std: v }), onCode: v => STORE.put(l.id, { code: v }),
    onPass: code => { const was = STORE.get(l.id).done; STORE.put(l.id, { pass: code, code, done: was || Date.now() }); fin(true); toast(was ? 'すべて合格。新しいコードを部品として保存しました' : `すべて合格。${l.file} を基板に載せました`); } });
  leave = () => b.destroy(); const idle = window.requestIdleCallback || (f => setTimeout(f, 800)); idle(() => { if (shown === l.id) RUN.parts(l.n).catch(() => { }); });
}

function lab() {
  const SM = window.SAMPLES, FILE = { py: 'main.py', asm: 'main.s', v: 'main.v', c: 'main.c' }; let lang = STORE.lab('lang') || 'py', bench = null;
  main.innerHTML = `<div class="page"><h1>実験室</h1><p class="lead" id="lab-lead"></p><div class="labbar"><div class="seg" role="group" aria-label="言語">${Object.keys(SM).map(k => `<button data-l="${k}">${{ py: 'Python', asm: 'アセンブリ', v: 'Verilog', c: 'C' }[k]}</button>`).join('')}</div><label for="lab-s">サンプル</label><select id="lab-s"></select></div><section aria-label="作業台" id="bench"></section></div>`;
  const LEAD = { py: 'これまでの38個のファイルを、すべて import できます。合格した部品は、あなたのコードが使われます。', asm: 'RISC-V（RV32IM）の命令が使えます。「1命令ずつ」で、レジスタの変化を追えます。', v: '入力の変化を「入力の波形」に書き、出力の波形を見ます。', c: 'あなたのコンパイラで翻訳し、あなたのOSの上で動かします。使えるのは int、if、while、関数、文字列です。' };
  const show = async () => {
    bench?.destroy(); for (const b of main.querySelectorAll('[data-l]')) b.setAttribute('aria-pressed', b.dataset.l === lang); main.querySelector('#lab-lead').textContent = LEAD[lang]; const my = lang;
    main.querySelector('#lab-s').innerHTML = '<option value="">選んで読み込む</option>' + SM[lang].map((s, i) => `<option value="${i}">${esc(s[0])}</option>`).join('');
    const sh = lang === 'c' ? await RUN.lesson('shell') : null; if (my !== lang || shown !== 'lab') return; const host = document.createElement('section'); host.id = 'bench'; host.setAttribute('aria-label', '作業台'); main.querySelector('#bench').replaceWith(host);
    bench = new window.Bench(host, { lab: true, key: 'lab-' + lang, lang, file: FILE[lang], n: 99, code: STORE.lab('c-' + lang) ?? SM[lang][0][1], starter: SM[lang][0][1], demo: STORE.lab('d-v') ?? SM.v[0][2], onDemo: v => STORE.lab('d-v', v), use: sh?.use, lib: sh?.lib, driver: '', onCode: v => STORE.lab('c-' + my, v) });
  };
  main.querySelector('.seg').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.l !== lang) { lang = b.dataset.l; STORE.lab('lang', lang); show(); } });
  main.querySelector('#lab-s').addEventListener('change', e => { const s = SM[lang][e.target.value]; if (!s || !bench) return; bench.ed.value = s[1]; STORE.lab('c-' + lang, s[1]); if (s[2]) { bench.dem.value = s[2]; STORE.lab('d-v', s[2]); } const ki = main.querySelector('#b-lab-' + lang + '-in'); if (ki) ki.value = s[3] || ''; bench.showUse(); bench.tab('code'); bench.html('<p class="empty">読み込みました。「実行」で動かします。</p>'); });
  show(); leave = () => bench?.destroy();
}
window.APP = { toast };
addEventListener('hashchange', route);
document.getElementById('skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });
STORE.on(kind => { if (kind === 'remote') { if (shown === 'home') { shown = null; leave?.(); leave = null; route(); } else if (C.byId[shown] && !main.contains(document.activeElement)) { shown = null; route(); } } });
route(); STORE.connect();
})();
