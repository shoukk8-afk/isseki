// 本文中の動く図の土台。図は W.def(名前, 関数) で登録し、figure[data-w] に描く
(function () {
'use strict';
const { esc, inline, highlight } = window.MD, defs = {}; let uid = 0;
const W = {
  esc, inline, highlight, id: () => 'w' + (++uid), def(n, f) { defs[n] = f; }, names: () => Object.keys(defs),
  mount(root) { for (const el of root.querySelectorAll('figure[data-w]')) { const f = defs[el.dataset.w]; if (!f) { el.hidden = true; continue; } try { f(el); } catch (e) { console.error('図 ' + el.dataset.w, e); el.hidden = true; } } },
  hex: (n, w = 8) => '0x' + (n >>> 0).toString(16).padStart(w, '0'),
  wire: (d, v) => `<path d="${d}" fill="none" stroke="var(--${v ? 'on' : 'off'})" stroke-width="${v ? 3.4 : 2.2}" stroke-linejoin="round"/>`,
  dot: (x, y, v) => `<circle cx="${x}" cy="${y}" r="3.6" fill="var(--${v ? 'on' : 'off'})"/>`,
  text: (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.s || 14}" text-anchor="${o.a || 'middle'}" ${o.b ? 'font-weight="700"' : ''} ${o.m ? 'class="m"' : ''} ${o.f ? `fill="${o.f}"` : ''}>${esc(t)}</text>`,
  nand: (x, y, v) => `<path d="M${x} ${y - 16}h16a16 16 0 0 1 0 32h-16z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.8"/><circle cx="${x + 36}" cy="${y}" r="4" fill="var(--${v ? 'on' : 'paper'})" stroke="var(--ink)" stroke-width="1.8"/>`,
  block: (x, y, w, h, t, on, sub) => `<g class="blk${on ? ' on' : ''}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>${W.text(x + w / 2, y + h / 2 + (sub ? -2 : 5), t, { b: on, s: 13.5 })}${sub ? W.text(x + w / 2, y + h / 2 + 15, sub, { m: 1, s: 12.5 }) : ''}</g>`,
  // 0/1 のボタン。押すと反転する
  bit: (k, v, label) => `<button type="button" class="bit${v ? ' on' : ''}" data-b="${k}" aria-pressed="${!!v}" aria-label="${esc(label)}">${v ? 1 : 0}</button>`,
  onBit(el, f) { el.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; f(b.dataset.b); el.querySelector(`[data-b="${b.dataset.b}"]`)?.focus({ preventScroll: true }); }); },
  // 「次へ」で進む説明。draw(i) は { html, cap } を返す
  steps(el, n, draw) {
    let i = 0; el.innerHTML = '<div class="stage"></div><p class="cap" role="status"></p><div class="row"><button type="button" class="btn quiet small" data-go="-1">戻る</button><button type="button" class="btn small" data-go="1">次へ</button><span class="pos"></span></div>';
    const [st, cap] = el.children, show = () => { const r = draw(i); st.innerHTML = r.html; cap.innerHTML = inline(r.cap); el.querySelector('.pos').textContent = `${i + 1} / ${n}`; el.querySelector('[data-go="-1"]').disabled = i === 0; el.querySelector('[data-go="1"]').textContent = i === n - 1 ? '最初から' : '次へ'; };
    el.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (!b) return; i = b.dataset.go === '1' ? (i + 1) % n : Math.max(0, i - 1); show(); }); show(); return { show, set(k) { i = k; show(); } };
  },
  seg: (name, items, cur) => `<div class="seg" role="group" aria-label="${esc(name)}">${items.map(([k, t]) => `<button type="button" data-g="${k}" aria-pressed="${k === cur}">${esc(t)}</button>`).join('')}</div>`,
  onSeg(el, f) { el.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); f(b.dataset.g); }); },
};
window.W = W;
})();
