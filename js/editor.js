// textarea の上に色分けした文字を重ねる、小さなエディタ
(function () {
'use strict';
class Editor {
  constructor(host, { lang, value = '', onInput, onRun, onTest, readOnly = false, label, id }) {
    this.lang = lang; this.onInput = onInput; this.marks = [];
    host.innerHTML = `<div class="ed"><div class="gut" aria-hidden="true"><div></div></div><div class="area"><div class="marks"></div><pre aria-hidden="true"></pre><textarea spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off"></textarea></div></div>`;
    this.el = host.firstChild; this.gut = this.el.querySelector('.gut div'); this.pre = this.el.querySelector('pre'); this.ta = this.el.querySelector('textarea'); this.mk = this.el.querySelector('.marks');
    this.ta.id = id; this.ta.setAttribute('aria-label', label); this.ta.readOnly = readOnly; this.ta.value = value;
    this.ta.addEventListener('input', () => { this.setMarks([]); this.draw(); this.onInput?.(this.ta.value); });
    this.ta.addEventListener('scroll', () => this.sync());
    let esc = false; // Esc のあとの Tab は、ふつうにフォーカスを移す
    this.ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { esc = true; return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); (e.shiftKey ? onRun : onTest)?.(); return; }
      if (e.isComposing || readOnly) return;
      if (e.key === 'Tab' && !esc) { e.preventDefault(); this.indent(e.shiftKey); }
      else if (e.key === 'Enter') { e.preventDefault(); this.newline(); }
      if (e.key !== 'Shift') esc = false;
    });
    this.draw();
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; this.setMarks([]); this.draw(); this.ta.scrollTop = 0; this.sync(); }
  get unit() { return this.lang === 'py' || this.lang === 'asm' ? '    ' : '  '; }
  insert(s) { if (!document.execCommand('insertText', false, s)) { this.ta.setRangeText(s, this.ta.selectionStart, this.ta.selectionEnd, 'end'); this.ta.dispatchEvent(new Event('input')); } }
  newline() {
    const { value: v, selectionStart: a } = this.ta, line = v.slice(v.lastIndexOf('\n', a - 1) + 1, a); let pad = /^[ \t]*/.exec(line)[0];
    if (this.lang === 'py' ? /:\s*(#.*)?$/.test(line) : this.lang === 'asm' ? false : /(\{|\bbegin)\s*$/.test(line)) pad += this.unit;
    this.insert('\n' + pad);
  }
  indent(back) {
    const t = this.ta, v = t.value, a = t.selectionStart, b = t.selectionEnd, u = this.unit;
    if (a === b && !back) { const col = a - v.lastIndexOf('\n', a - 1) - 1; this.insert(' '.repeat(u.length - col % u.length)); return; }
    const s = v.lastIndexOf('\n', a - 1) + 1; let e = v.indexOf('\n', b > a ? b - 1 : b); if (e < 0) e = v.length;
    const r = v.slice(s, e).split('\n').map(l => back ? l.replace(new RegExp(`^ {1,${u.length}}`), '') : l && u + l).join('\n');
    t.setSelectionRange(s, e); this.insert(r); t.setSelectionRange(s, s + r.length);
  }
  draw() {
    const v = this.ta.value, n = v.split('\n').length;
    this.pre.innerHTML = window.MD.highlight(this.lang, v) + '\n';
    if (this.n !== n) { this.n = n; this.gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); }
    this.sync();
  }
  sync() { const { scrollLeft: x, scrollTop: y } = this.ta; this.pre.style.transform = `translate(${-x}px,${-y}px)`; this.gut.style.transform = this.mk.style.transform = `translateY(${-y}px)`; }
  lineHeight() { return parseFloat(getComputedStyle(this.el).lineHeight) || 22; }
  setMarks(ms, reveal) { // [{line, kind}]
    this.marks = ms; const lh = this.lineHeight();
    this.mk.innerHTML = ms.map(m => `<i class="${m.kind || ''}" style="top:${10 + (m.line - 1) * lh}px"></i>`).join('');
    if (reveal && ms.length) { const y = 10 + (ms[0].line - 1) * lh; if (y < this.ta.scrollTop + lh || y > this.ta.scrollTop + this.ta.clientHeight - 2 * lh) this.ta.scrollTop = Math.max(0, y - this.ta.clientHeight / 2); this.sync(); }
  }
}
window.Editor = Editor;
})();
