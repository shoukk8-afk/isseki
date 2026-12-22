// ホーム: 進み具合をそのままプリント基板として描く。終えた部品だけ、チップが載る
(function () {
'use strict';
const C = window.COURSE, { esc } = window.MD;
// 言語ごとにパッケージの形を変える
function pkg(lang, done, text = '') {
  const pad = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#e3b341"/>`; let pads = '', out = '', body = '', b;
  if (lang === 'py') { b = [15, 9, 42, 40]; for (let i = 0; i < 6; i++) { const p = 18.4 + i * 6.4; pads += pad(p, 2, 3.4, 9) + pad(p, 47, 3.4, 9) + (i < 6 ? pad(8, 11.5 + i * 6.1, 9, 3.4) + pad(55, 11.5 + i * 6.1, 9, 3.4) : ''); } }
  else if (lang === 'asm') { b = [7, 13, 58, 32]; for (let i = 0; i < 7; i++) pads += pad(10.5 + i * 8, 4, 4.4, 11) + pad(10.5 + i * 8, 43, 4.4, 11); }
  else if (lang === 'v') { b = [11, 4, 50, 50]; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) pads += `<circle cx="${18 + x * 9}" cy="${11 + y * 9}" r="2.7" fill="#e3b341"/>`; }
  else { b = [18, 9, 36, 40]; for (let i = 0; i < 4; i++) pads += pad(8, 12.5 + i * 9.4, 12, 4.6) + pad(52, 12.5 + i * 9.4, 12, 4.6); }
  const [x, y, w, h] = b; out = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#f4f7f5" stroke-width="1.3"/><circle cx="${x + 5}" cy="${y + 5}" r="1.6" fill="#f4f7f5"/>`;
  if (done) { const fs = Math.min(10, (w - 6) / Math.max(1, text.length) / .58); body = `<g class="body"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="#17191a"/><path d="M${x} ${y + 1.2}h${w}" stroke="#4c5254" stroke-width="1"/><circle cx="${x + 5.5}" cy="${y + 6}" r="1.9" fill="#3b4042"/><text x="${x + w / 2}" y="${y + h / 2 + 4.5}" text-anchor="middle" font-size="${fs.toFixed(1)}" fill="#cfd6d4" font-family="var(--mono)">${esc(text)}</text></g>`; }
  return `<svg viewBox="0 0 72 58" aria-hidden="true">${pads}${out}${body}</svg>`;
}
const chipOf = (l, done) => pkg(l.lang, done, l.file.replace(/\.\w+$/, ''));

function home(main) {
  const S = window.STORE, nx = S.next(), n = S.count(), all = C.LESSONS.length, started = n > 0 || C.LESSONS.some(l => S.get(l.id).code);
  const zone = p => { const k = p.lessons.filter(l => S.isDone(l.id)).length; return `<section class="zone z-${p.id}" aria-labelledby="z-${p.id}"><h2 id="z-${p.id}">${p.name}<span>${k} / ${p.lessons.length}</span></h2><p>${p.lead}</p><ul class="chips">${p.lessons.map(l => { const d = S.isDone(l.id); return `<li><a class="slot${l === nx ? ' next' : ''}" href="#${l.id}" data-id="${l.id}" aria-label="${l.n}番 ${esc(l.title)}、${C.LANG[l.lang]}、${d ? '実装ずみ' : l === nx ? '次に作る部品' : '未実装'}">${chipOf(l, d)}<span>${esc(l.title)}</span></a></li>`; }).join('')}${p.id === 'power' ? `<li><a class="power-sw" href="#machine"><svg viewBox="0 0 58 58" aria-hidden="true"><rect x="5" y="5" width="48" height="48" rx="3" fill="#c9d1cf"/><circle cx="29" cy="29" r="16" fill="#17191a"/><path d="M23 24a8.5 8.5 0 1 0 12 0M29 20v9" stroke="#e3b341" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M1 13h4M1 45h4M53 13h4M53 45h4" stroke="#e3b341" stroke-width="5"/></svg><span>電源を入れる</span></a></li>` : ''}</ul></section>`; };
  main.innerHTML = `<div class="board"><div class="board-in">
    <div class="hero"><div><h1>トランジスタ1個から、動くコンピュータまで</h1>
      <p>CPUも、GPUも、コンパイラも、OSも、自分で書きます。書いたコードはこのページの中で本当に動き、テストで確かめられ、次の部品の材料になります。38個そろうと、1台のコンピュータとして起動します。</p>
      <div class="cta">${nx ? `<a class="btn" href="#${nx.id}">${started ? '続きを作る' : '1つめを作る'}: ${esc(nx.title)}</a>` : '<a class="btn" href="#machine">完成したマシンの電源を入れる</a>'}<a class="btn onboard" href="#lab">実験室で自由に書く</a></div>
      <p class="count">${n ? `${all}個のうち${n}個を実装しました。` : `Python、RISC-Vアセンブリ、Verilog、C。全部で${all}個、約${Math.round(C.LESSONS.reduce((s, l) => s + l.min, 0) / 60)}時間。`}</p></div>
      <figure class="lcd"><canvas width="128" height="96" role="img" aria-label="回転する四角すいと旗。自作のGPUが描いている画面"></canvas><figcaption>完成品の画面です。模範解答のカーネルとデモが、いまこのページのRISC-Vシミュレータの上で動いています。</figcaption></figure></div>
    <div class="zones"><svg aria-hidden="true"></svg>${C.PARTS.map(zone).join('')}
      <div class="legend"><p>チップの形は、使う言語を表します。金色のパッドだけの場所は、まだ何も載っていません。</p><ul>${[['py', 'Python'], ['asm', 'アセンブリ'], ['v', 'Verilog'], ['c', 'C']].map(([k, t]) => `<li>${pkg(k, true, '')}${t}</li>`).join('')}</ul></div></div>
  </div></div>
  <div class="below"><section><h2>何が要るか</h2><p>ブラウザだけです。インストールも、電子工作もありません。</p><p>Pythonの変数、関数、クラス、リストを使ったことがあれば始められます。アセンブリ、Verilog、Cは、使う回に初めから説明します。</p></section>
    <section><h2>どう進むか</h2><p>読む、書く、テストする、の順です。詰まったらヒントを1つずつ開き、模範解答と見比べられます。</p><p>順番どおりが基本ですが、どこからでも始められます。まだ作っていない部品は、標準の部品が代わりに動きます。</p><p>書いたコードと進み具合は、このブラウザに自動で保存されます。${window.claude?.use ? 'Claudeにサインインしていれば、あなただけが読める場所にも控えを取り、別の端末で続きを始められます。' : '閲覧データを消すと、記録も消えます。'}</p></section>
    <section><h2>どこまで本物か</h2><p>CPUが読むのはRISC-Vの本物の機械語です。カーネルは、広く使われているエミュレータQEMUの上でも起動します。</p><p>VerilogのCPUは、FPGA用の合成ツールを通ります。GPUの命令だけは、このコース独自のものです。</p><p id="wipe"><button class="link" data-wipe>記録を全部消して、最初からやり直す</button></p></section></div>`;
  const w = main.querySelector('[data-wipe]'); w.addEventListener('click', () => { if (!w.dataset.sure) { w.dataset.sure = 1; w.textContent = 'もう一度押すと、書いたコードと進み具合がすべて消えます'; setTimeout(() => { if (w.isConnected) { delete w.dataset.sure; w.textContent = '記録を全部消して、最初からやり直す'; } }, 5000); return; } S.reset(); window.APP.toast('記録を消しました'); });
  const zs = main.querySelector('.zones'), ro = new ResizeObserver(() => traces(zs)); ro.observe(zs); document.fonts?.ready.then(() => zs.isConnected && traces(zs));
  const stop = lcd(main.querySelector('.lcd canvas')); return () => { ro.disconnect(); stop(); };
}
// 部品 i から i+1 へ、角を45度に落とした配線を引く
function traces(zs) {
  const svg = zs.querySelector('svg'); if (getComputedStyle(svg).display === 'none') return;
  const o = zs.getBoundingClientRect(), box = id => { const r = zs.querySelector(`[data-id="${id}"] svg`).getBoundingClientRect(); return { l: r.left - o.left + 5, r: r.right - o.left - 5, y: r.top - o.top + r.height / 2, t: r.top - o.top }; };
  const zoneTop = {}, zoneBox = {}; for (const p of C.PARTS) { const r = zs.querySelector('.z-' + p.id).getBoundingClientRect(); zoneTop[p.id] = r.top - o.top; zoneBox[p.id] = { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; }
  const path = pts => { const P = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]); let d = `M${P[0]}`; for (let i = 1; i < P.length - 1; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], cut = (u, v) => { const L = Math.hypot(v[0] - u[0], v[1] - u[1]), k = Math.min(9, L / 2); return [v[0] - (v[0] - u[0]) / L * k, v[1] - (v[1] - u[1]) / L * k]; }; if ((a[0] === b[0]) === (b[0] === c[0])) continue; d += `L${cut(a, b)}L${cut(c, b)}`; } return d + `L${P[P.length - 1]}`; };
  let dim = '', lit = '';
  C.LESSONS.slice(0, -1).forEach((l, i) => {
    const m = C.LESSONS[i + 1], a = box(l.id), b = box(m.id), za = zoneBox[l.part.id], zb = zoneBox[m.part.id], on = window.STORE.isDone(l.id);
    for (const k of [-1, 0, 1]) {
      const e = k * 5, xa = za.r + 13 + e, xb = zb.l - 13 + e; let pts;
      if (l.part === m.part) pts = [[a.r, a.y + e], [b.l, b.y + e]];
      else if (Math.abs(za.t - zb.t) < 4 || Math.abs(xa - xb) < 14) pts = [[a.r, a.y + e], [xa, a.y + e], [xa, b.y + e], [b.l, b.y + e]];
      else { const yg = (zb.t > za.t ? zb.t : zb.b) + (zb.t > za.t ? -13 : 13) + e; pts = [[a.r, a.y + e], [xa, a.y + e], [xa, yg], [xb, yg], [xb, b.y + e], [b.l, b.y + e]]; }
      const d = path(pts); if (on) lit += d; else dim += d;
    }
  });
  svg.innerHTML = `<path d="${dim}" fill="none" stroke="var(--trace)" stroke-width="2"/><path d="${lit}" fill="none" stroke="#e3b341" stroke-width="2"/>`;
}
// 完成品の画面。止まって見える設定の人には、1枚だけ描く
function lcd(cv) {
  let alive = true; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.RUN.text('py/os.json').then(t => {
    if (!alive) return; const m = prebuilt(JSON.parse(t)); m.input.push(...new TextEncoder().encode('draw\n')); m.run(260000); window.DRAW.fb(cv, m.fb); if (still) return;
    const seen = new IntersectionObserver(es => { vis = es[0].isIntersecting; }); let vis = true, last = 0; seen.observe(cv);
    const loop = t => { if (!alive) { seen.disconnect(); return; } if (vis && t - last > 30) { last = t; m.run(5200); if (m.fbDirty) { m.fbDirty = false; window.DRAW.fb(cv, m.fb); } } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }).catch(() => { });
  return () => { alive = false; };
}
function prebuilt(j) { const b = Uint8Array.from(atob(j.code), c => c.charCodeAt(0)); return new window.RV.Machine({ bytes: b, base: 0x80000000, entry: j.entry, lineOf: new Map(), srcOf: new Map(), symbols: {} }, {}); }
window.BOARD = { home, pkg, chipOf, prebuilt };
})();
