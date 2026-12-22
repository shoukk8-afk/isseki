// 進み具合とコードの保存。まずブラウザの localStorage に書き、サインインしていればクラウド（db）にも同じものを置く。
(function () {
'use strict';
const KEY = 'isseki.v1';
let S = { v: 1, l: {}, lab: {}, last: null }, remote = null, timers = {}, busy = {}, again = {};
try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x && x.v === 1) S = { ...S, ...x }; } catch { /* 保存できない環境でも動く */ }
const listeners = new Set();
const flush = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* 同上 */ } };
const blank = () => ({ code: null, t: 0, pass: null, done: 0, hints: 0, quiz: {}, std: false });
const get = id => ({ ...blank(), ...S.l[id] });
function put(id, patch) {
  S.l[id] = { ...get(id), ...patch, t: Date.now() }; flush();
  clearTimeout(timers[id]); timers[id] = setTimeout(() => push(id), 1500);
  if ('done' in patch) listeners.forEach(f => f());
}
async function push(id) {
  if (!remote || !S.l[id]) return; if (busy[id]) { again[id] = true; return; }
  busy[id] = true;
  try { await remote.db.doc(`data/users/${remote.id}/l-${id}`).set(S.l[id]); } catch (e) { console.warn('保存できませんでした', e); }
  busy[id] = false; if (again[id]) { again[id] = false; push(id); }
}
// 2 つの端末の記録を合わせる: コードは新しいほう、合格の記録はどちらかにあれば残す
function merge(a, b) {
  const [n, o] = (a.t || 0) >= (b.t || 0) ? [a, b] : [b, a];
  return { ...blank(), ...o, ...n, pass: n.pass ?? o.pass ?? null, done: n.done || o.done || 0, hints: Math.max(a.hints || 0, b.hints || 0), quiz: { ...o.quiz, ...n.quiz } };
}
async function connect() {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const snap = await db.collection(`data/users/${id}`).get(); remote = { db, id }; const seen = new Set(); let changed = false;
    for (const d of snap.docs) {
      const k = d.id.replace(/^l-/, ''); if (!window.COURSE.byId[k]) continue; seen.add(k);
      const mine = S.l[k], theirs = { ...d.data() }, m = mine ? merge(mine, theirs) : { ...blank(), ...theirs };
      if (JSON.stringify(m) !== JSON.stringify(mine)) { S.l[k] = m; changed = true; }
      if (mine && (mine.t || 0) > (theirs.t || 0)) push(k);
    }
    if (!snap.metadata?.fromCache) for (const k of Object.keys(S.l)) if (!seen.has(k)) push(k);
    if (changed) { flush(); listeners.forEach(f => f('remote')); }
  } catch (e) { console.warn('クラウドの記録を読めませんでした', e); }
}
addEventListener('pagehide', flush);
window.STORE = {
  get, put, connect, on: f => listeners.add(f), isDone: id => !!S.l[id]?.done,
  count: () => window.COURSE.LESSONS.filter(l => S.l[l.id]?.done).length,
  next: () => window.COURSE.LESSONS.find(l => !S.l[l.id]?.done) || null,
  lab: (k, v) => { if (v === undefined) return S.lab[k]; S.lab[k] = v; flush(); },
  reset() { const ids = Object.keys(S.l); ids.forEach(id => clearTimeout(timers[id])); S = { v: 1, l: {}, lab: {}, last: null }; flush(); if (remote) for (const id of ids) remote.db.doc(`data/users/${remote.id}/l-${id}`).delete().catch(() => {}); listeners.forEach(f => f('remote')); },
};
})();
