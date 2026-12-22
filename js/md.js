// 小さな Markdown 描画と、4 言語の色分け
(function () {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const words = s => new RegExp('^(?:' + s.trim().split(/\s+/).join('|') + ')$');
const REG = /^(?:x(?:[12]?\d|3[01])|zero|ra|sp|gp|tp|fp|t[0-6]|s(?:\d|1[01])|a[0-7])$/;
// 言語ごとに [正規表現, 種類または関数] を先頭から試す
const RULES = {
  py: [[/#.*/y, 'c'], [/[rbf]?"""[\s\S]*?(?:"""|$)|[rbf]?"(?:\\.|[^"\\\n])*"?|[rbf]?'(?:\\.|[^'\\\n])*'?/y, 's'], [/@[\w.]+/y, 'f'], [/\b(?:0x[\da-fA-F]+|0b[01]+|\d+(?:\.\d+)?)\b/y, 'n'],
    [/[A-Za-z_]\w*/y, (w, p) => /\b(?:def|class)\s+$/.test(p) ? 'f l' : words('def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda None True False global nonlocal yield assert del').test(w) ? 'k' : '']],
  asm: [[/#.*|\/\/.*/y, 'c'], [/"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])'?/y, 's'], [/[.\w$]+:/y, 'l'], [/\.[A-Za-z]\w*/y, 'k'], [/-?\b(?:0x[\da-fA-F]+|0b[01]+|\d+)\b/y, 'n'],
    [/[A-Za-z_][\w.]*/y, (w, p) => /(?:^|\n|:)[ \t]*$/.test(p) ? 'f' : REG.test(w) ? 'r' : '']],
  v: [[/\/\/.*|\/\*[\s\S]*?(?:\*\/|$)/y, 'c'], [/"(?:\\.|[^"\\\n])*"?/y, 's'], [/\d*'s?[bodhBODH][\da-fA-F_xzXZ]+|\b\d+\b/y, 'n'],
    [/[$A-Za-z_][\w$]*/y, w => words('module endmodule input output inout wire reg assign always posedge negedge begin end if else case casez endcase default parameter localparam integer signed initial for generate endgenerate').test(w) ? 'k' : w[0] === '$' ? 'f' : '']],
  c: [[/\/\/.*|\/\*[\s\S]*?(?:\*\/|$)/y, 'c'], [/"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/y, 's'], [/\b(?:0x[\da-fA-F]+|\d+)\b/y, 'n'],
    [/[A-Za-z_]\w*/y, (w, p, n) => words('int char void if else while for return break continue unsigned const static').test(w) ? 'k' : /^\s*\(/.test(n) ? 'f' : '']],
};
function highlight(lang, src) {
  const rules = RULES[lang]; if (!rules) return esc(src);
  let out = '', i = 0, plain = '';
  outer: while (i < src.length) {
    for (const [re, kind] of rules) {
      re.lastIndex = i; const m = re.exec(src); if (!m || !m[0]) continue;
      const k = typeof kind === 'function' ? kind(m[0], src.slice(Math.max(0, i - 40), i), src.slice(i + m[0].length, i + m[0].length + 8)) : kind;
      if (plain) { out += esc(plain); plain = ''; }
      out += k ? `<span class="${k}">${esc(m[0])}</span>` : esc(m[0]); i += m[0].length; continue outer;
    }
    plain += src[i++];
  }
  return out + esc(plain);
}
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  s = esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+|#[\w-]+)\)/g, '<a href="$2">$1</a>');
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}
const FENCE = { python: 'py', py: 'py', asm: 'asm', verilog: 'v', v: 'v', c: 'c' };
function render(md) {
  const L = md.split('\n'); let h = '', i = 0;
  const cells = r => r.replace(/^\s*\||\|\s*$/g, '').split(/(?<!\\)\|/).map(c => inline(c.trim().replace(/\\\|/g, '|')));
  while (i < L.length) {
    const l = L[i]; let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^```(\w*)/.exec(l))) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; h += `<pre><code>${highlight(FENCE[m[1]], b.join('\n'))}</code></pre>`; continue; }
    if ((m = /^(##+)\s+(.*)/.exec(l))) { const n = Math.min(4, m[1].length); h += `<h${n}>${inline(m[2])}</h${n}>`; i++; continue; }
    if ((m = /^\{\{w:(\w+)\}\}/.exec(l))) { h += `<figure class="w" data-w="${m[1]}"></figure>`; i++; continue; }
    if (/^\s*\|/.test(l)) {
      const head = cells(l); i += 2; let rows = ''; while (i < L.length && /^\s*\|/.test(L[i])) rows += '<tr>' + cells(L[i++]).map(c => `<td>${c}</td>`).join('') + '</tr>';
      h += `<div class="scroll"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`; continue;
    }
    if (/^> ?/.test(l)) { const b = []; while (i < L.length && /^> ?/.test(L[i])) b.push(L[i++].replace(/^> ?/, '')); h += `<blockquote>${inline(b.join(''))}</blockquote>`; continue; }
    if ((m = /^(\d+\.|-)\s+/.exec(l))) {
      const tag = m[1] === '-' ? 'ul' : 'ol', re = m[1] === '-' ? /^-\s+/ : /^\d+\.\s+/; h += `<${tag}>`;
      while (i < L.length && re.test(L[i])) {
        let t = inline(L[i++].replace(re, '')); const sub = [];
        while (i < L.length && /^\s{2,}\S/.test(L[i])) sub.push(L[i++].trim());
        if (sub.length && /^-\s/.test(sub[0])) t += '<ul>' + sub.map(x => `<li>${inline(x.replace(/^-\s+/, ''))}</li>`).join('') + '</ul>'; else if (sub.length) t += inline(sub.join(''));
        h += `<li>${t}</li>`;
      }
      h += `</${tag}>`; continue;
    }
    const p = []; while (i < L.length && L[i].trim() && !/^(```|##|\{\{w:|\s*\||> |- |\d+\. )/.test(L[i])) p.push(L[i++]);
    if (!p.length) p.push(L[i++]);
    h += `<p>${inline(p.join(''))}</p>`;
  }
  return h;
}
window.MD = { esc, render, inline, highlight };
})();
