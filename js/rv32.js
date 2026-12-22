// RV32IM + Zicsr のアセンブラとシミュレータ。
// メモリマップは QEMU の virt マシンに合わせてある（GPU とフレームバッファだけは独自）。
(function (root) {
'use strict';
const ABI = 'zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');
const REG = {}; ABI.forEach((n, i) => { REG[n] = i; REG['x' + i] = i; }); REG.fp = 8;
const CSR = { mstatus: 0x300, misa: 0x301, mie: 0x304, mtvec: 0x305, mscratch: 0x340, mepc: 0x341, mcause: 0x342, mtval: 0x343, mip: 0x344, pmpcfg0: 0x3a0, pmpaddr0: 0x3b0, mcycle: 0xb00, cycle: 0xc00, mhartid: 0xf14 };
const MAP = { RAM: 0x80000000, RAMSIZE: 0x100000, UART: 0x10000000, MTIMECMP: 0x02004000, MTIME: 0x0200bff8, EXIT: 0x00100000, FB: 0x20000000, W: 128, H: 96, GPU: 0x30000000 };

const R = { add: [0, 0], sub: [0, 32], sll: [1, 0], slt: [2, 0], sltu: [3, 0], xor: [4, 0], srl: [5, 0], sra: [5, 32], or: [6, 0], and: [7, 0], mul: [0, 1], mulh: [1, 1], mulhsu: [2, 1], mulhu: [3, 1], div: [4, 1], divu: [5, 1], rem: [6, 1], remu: [7, 1] };
const I = { addi: 0, slti: 2, sltiu: 3, xori: 4, ori: 6, andi: 7 };
const SH = { slli: [1, 0], srli: [5, 0], srai: [5, 32] };
const LD = { lb: 0, lh: 1, lw: 2, lbu: 4, lhu: 5 };
const ST = { sb: 0, sh: 1, sw: 2 };
const BR = { beq: 0, bne: 1, blt: 4, bge: 5, bltu: 6, bgeu: 7 };
const BRZ = { beqz: ['beq', 0], bnez: ['bne', 0], bltz: ['blt', 0], bgez: ['bge', 0], blez: ['bge', 1], bgtz: ['blt', 1] };
const BRS = { bgt: 'blt', ble: 'bge', bgtu: 'bltu', bleu: 'bgeu' };
const CS = { csrrw: 1, csrrs: 2, csrrc: 3, csrrwi: 5, csrrsi: 6, csrrci: 7 };

class AsmError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '#' || (c === '/' && s[i + 1] === '/')) return s.slice(0, i);
  }
  return s;
}
function splitArgs(s) {
  const out = []; let cur = '', q = null, d = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') cur += s[++i] ?? ''; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(') d++; if (c === ')') d--;
    if (c === ',' && d === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const ESC = { n: 10, t: 9, r: 13, 0: 0, '\\': 92, '"': 34, "'": 39 };
function strBytes(s, line) {
  if (!/^".*"$/.test(s)) throw new AsmError('文字列は "..." で囲んでください', line);
  const out = [], t = s.slice(1, -1); let plain = '';
  const flush = () => { if (plain) { out.push(...new TextEncoder().encode(plain)); plain = ''; } };
  for (let i = 0; i < t.length; i++) { if (t[i] === '\\') { flush(); out.push(ESC[t[++i]] ?? t.charCodeAt(i)); } else plain += t[i]; }
  flush(); return out;
}

function assemble(src, opt = {}) {
  const base = opt.base ?? MAP.RAM;
  const secs = { text: [], rodata: [], data: [], bss: [] }, size = { text: 0, rodata: 0, data: 0, bss: 0 };
  const labels = new Map(), equ = new Map(), locals = []; let sec = 'text';
  const lines = src.split('\n');

  function evalExpr(s, line, pc, soft) {
    let p = 0; const str = s.trim();
    const ws = () => { while (/\s/.test(str[p] ?? '')) p++; };
    function atom() {
      ws();
      if (str[p] === '-') { p++; return -atom(); }
      if (str[p] === '~') { p++; return ~atom(); }
      if (str[p] === '(') { p++; const v = add(); ws(); p++; return v; }
      let m = /^%(hi|lo)\(/.exec(str.slice(p));
      if (m) { p += m[0].length; const v = add(); ws(); p++; return m[1] === 'hi' ? ((v + 0x800) >>> 12) & 0xfffff : (v << 20) >> 20; }
      m = /^'(\\.|[^'])'/.exec(str.slice(p));
      if (m) { p += m[0].length; return m[1][0] === '\\' ? ESC[m[1][1]] ?? 0 : m[1].codePointAt(0); }
      m = /^0[xX][0-9a-fA-F_]+|^0[bB][01_]+|^(\d+)([fb])\b|^\d+/.exec(str.slice(p));
      if (m) {
        p += m[0].length;
        if (m[2]) {
          const n = m[1], c = locals.filter(l => l.n === n);
          const t = m[2] === 'b' ? c.filter(l => l.line <= line).pop() : c.find(l => l.line > line);
          if (!t) { if (soft) throw soft; throw new AsmError(`ローカルラベル ${m[0]} が見つかりません`, line); }
          return t.sec === undefined ? 0 : start[t.sec] + t.off;
        }
        return Number(m[0].replace(/_/g, ''));
      }
      m = /^[A-Za-z_.$][\w.$]*/.exec(str.slice(p));
      if (m) {
        p += m[0].length;
        if (m[0] === '.') return pc;
        if (equ.has(m[0])) return equ.get(m[0]);
        if (soft) throw soft;
        if (labels.has(m[0])) { const l = labels.get(m[0]); return start[l.sec] + l.off; }
        throw new AsmError(`「${m[0]}」というラベルや定数はありません`, line);
      }
      throw new AsmError(`式を読めません: ${str}`, line);
    }
    function mul() { let v = atom(); for (;;) { ws(); const c = str[p]; if (c === '*') { p++; v = v * atom(); } else if (c === '/') { p++; v = Math.trunc(v / atom()); } else if (str.startsWith('<<', p)) { p += 2; v = v << atom(); } else if (str.startsWith('>>', p)) { p += 2; v = v >>> atom(); } else return v; } }
    function add() { let v = mul(); for (;;) { ws(); const c = str[p]; if (c === '+') { p++; v += mul(); } else if (c === '-') { p++; v -= mul(); } else if (c === '|') { p++; v |= mul(); } else if (c === '&') { p++; v &= mul(); } else return v; } }
    const v = add(); ws();
    if (p < str.length) throw new AsmError(`式の途中に余分な文字があります: ${str.slice(p)}`, line);
    return v;
  }
  const NS = new Error('soft');
  const put = (line, len, gen, src) => { secs[sec].push({ off: size[sec], len, gen, line, src }); size[sec] += len; };

  lines.forEach((raw, idx) => {
    const line = idx + 1; let s = stripComment(raw).trim(), m;
    while ((m = /^([A-Za-z_.$][\w.$]*|\d+)\s*:\s*/.exec(s))) {
      if (/^\d+$/.test(m[1])) locals.push({ n: m[1], line, sec, off: size[sec] });
      else { if (labels.has(m[1])) throw new AsmError(`ラベル ${m[1]} が2回定義されています`, line); labels.set(m[1], { sec, off: size[sec], line }); }
      s = s.slice(m[0].length);
    }
    if (!s) return;
    m = /^(\S+)\s*([\s\S]*)$/.exec(s);
    const op = m[1].toLowerCase(), a = splitArgs(m[2]);
    if (op[0] === '.') return directive(op, a, line, s);
    const n = instSize(op, a, line);
    const o = size[sec], sc = sec;
    put(line, n, () => encode(op, a, line, start[sc] + o, n), s);
  });

  function directive(op, a, line) {
    const ev = x => evalExpr(x, line);
    switch (op) {
      case '.text': case '.data': case '.rodata': case '.bss': sec = op.slice(1); return;
      case '.section': { const n = (a[0] || '').replace(/^\./, '').split('.')[0]; if (!(n in secs)) throw new AsmError(`知らないセクション ${a[0]}`, line); sec = n; return; }
      case '.globl': case '.global': case '.type': case '.size': case '.option': case '.file': case '.attribute': return;
      case '.equ': case '.set': equ.set(a[0], evalExpr(a[1] ?? '', line)); return;
      case '.word': case '.half': case '.byte': {
        const w = { '.word': 4, '.half': 2, '.byte': 1 }[op];
        put(line, w * a.length, () => a.flatMap(x => { const v = ev(x) >>> 0; return Array.from({ length: w }, (_, i) => v >>> (8 * i) & 255); })); return;
      }
      case '.ascii': case '.asciz': case '.string': { const b = a.flatMap(x => { const t = strBytes(x, line); if (op !== '.ascii') t.push(0); return t; }); put(line, b.length, () => b); return; }
      case '.space': case '.zero': case '.skip': { const n = ev(a[0] ?? '0'); put(line, n, () => new Uint8Array(n)); return; }
      case '.align': case '.p2align': case '.balign': { const al = op === '.balign' ? ev(a[0]) : 1 << ev(a[0]); const pad = (al - size[sec] % al) % al; if (pad) put(line, pad, () => new Uint8Array(pad)); return; }
    }
    throw new AsmError(`知らない指示子です: ${op}`, line);
  }
  function instSize(op, a, line) {
    if (op === 'la' || op === 'call' || op === 'tail') return 8;
    if (op === 'li') { let v; try { v = evalExpr(a[1] ?? '', line, 0, NS); } catch (e) { if (e === NS) return 8; throw e; } v |= 0; return (v >= -2048 && v < 2048) || (v & 0xfff) === 0 ? 4 : 8; }
    return 4;
  }
  const align = (n, k) => (n + k - 1) & ~(k - 1);
  const start = {}; let at = base;
  for (const k of ['text', 'rodata', 'data', 'bss']) { start[k] = at; at = base + align(at - base + size[k], 16); }

  function encode(op, a, line, pc, n) {
    const need = k => { if (a.length !== k) throw new AsmError(`${op} には引数が ${k} 個必要です（${a.length} 個あります）`, line); };
    const reg = s => { const r = REG[s]; if (r === undefined) throw new AsmError(`「${s}」はレジスタ名ではありません`, line); return r; };
    const ev = s => evalExpr(s, line, pc);
    const fit = (v, b, what) => { const l = -(2 ** (b - 1)), h = 2 ** (b - 1) - 1; if (v < l || v > h) throw new AsmError(`${what ?? '即値'} ${v} は ${b} ビットに入りません（${l}〜${h}）`, line); return v; };
    const rT = (f7, rs2, rs1, f3, rd, o = 0x33) => (f7 << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | rd << 7 | o) >>> 0;
    const iT = (imm, rs1, f3, rd, o = 0x13) => ((imm & 0xfff) << 20 | rs1 << 15 | f3 << 12 | rd << 7 | o) >>> 0;
    const sT = (imm, rs2, rs1, f3) => ((imm >> 5 & 127) << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | (imm & 31) << 7 | 0x23) >>> 0;
    const bT = (d, rs2, rs1, f3) => { if (d & 1) throw new AsmError('分岐先が奇数番地です', line); fit(d, 13, '分岐距離'); return ((d >> 12 & 1) << 31 | (d >> 5 & 63) << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | (d >> 1 & 15) << 8 | (d >> 11 & 1) << 7 | 0x63) >>> 0; };
    const jT = (d, rd) => { fit(d, 21, 'ジャンプ距離'); return ((d >> 20 & 1) << 31 | (d >> 1 & 1023) << 21 | (d >> 11 & 1) << 20 | (d >> 12 & 255) << 12 | rd << 7 | 0x6f) >>> 0; };
    const uT = (v, rd, o) => (((v & 0xfffff) << 12) | rd << 7 | o) >>> 0;
    const mem = s => { const m = /^(.*)\(\s*(\w+)\s*\)$/.exec(s ?? ''); if (!m) throw new AsmError(`「オフセット(レジスタ)」の形で書いてください: ${s ?? ''}`, line); return [m[1].trim() ? fit(ev(m[1]), 12, 'オフセット') : 0, reg(m[2])]; };
    const pcrel = (t, rd, o2, f3, rd2) => { const d = (t - pc) | 0, hi = (d + 0x800) >> 12, lo = d - (hi << 12); return [uT(hi, rd, 0x17), iT(lo, rd, f3, rd2, o2)]; };
    const csr = s => { const c = CSR[s.toLowerCase()] ?? ev(s); return c; };
    const go = () => {
      if (R[op]) { need(3); const [f3, f7] = R[op]; if (REG[a[2]] === undefined && /^-?\d/.test(a[2])) throw new AsmError(`${op} の3つめはレジスタです。定数を足すなら ${op}i を使います`, line); return rT(f7, reg(a[2]), reg(a[1]), f3, reg(a[0])); }
      if (op in I) { need(3); return iT(fit(ev(a[2]), 12), reg(a[1]), I[op], reg(a[0])); }
      if (SH[op]) { need(3); const [f3, f7] = SH[op], v = ev(a[2]); if (v < 0 || v > 31) throw new AsmError('シフト量は 0〜31 です', line); return iT(f7 << 5 | v, reg(a[1]), f3, reg(a[0])); }
      if (op in LD) { need(2); const [o, b] = mem(a[1]); return iT(o, b, LD[op], reg(a[0]), 0x03); }
      if (op in ST) { need(2); const [o, b] = mem(a[1]); return sT(o, reg(a[0]), b, ST[op]); }
      if (op in BR) { need(3); return bT(ev(a[2]) - pc, reg(a[1]), reg(a[0]), BR[op]); }
      if (BRZ[op]) { need(2); const [o, sw] = BRZ[op], r = reg(a[0]); return bT(ev(a[1]) - pc, sw ? r : 0, sw ? 0 : r, BR[o]); }
      if (BRS[op]) { need(3); return bT(ev(a[2]) - pc, reg(a[0]), reg(a[1]), BR[BRS[op]]); }
      if (op in CS) { need(3); return iT(csr(a[1]), CS[op] >= 5 ? ev(a[2]) & 31 : reg(a[2]), CS[op], reg(a[0]), 0x73); }
      switch (op) {
        case 'lui': need(2); return uT(ev(a[1]), reg(a[0]), 0x37);
        case 'auipc': need(2); return uT(ev(a[1]), reg(a[0]), 0x17);
        case 'jal': if (a.length === 1) return jT(ev(a[0]) - pc, 1); need(2); return jT(ev(a[1]) - pc, reg(a[0]));
        case 'jalr': if (a.length === 1) return iT(0, reg(a[0]), 0, 1, 0x67); if (a.length === 3) return iT(fit(ev(a[2]), 12), reg(a[1]), 0, reg(a[0]), 0x67); { need(2); const [o, b] = mem(a[1]); return iT(o, b, 0, reg(a[0]), 0x67); }
        case 'j': need(1); return jT(ev(a[0]) - pc, 0);
        case 'jr': need(1); return iT(0, reg(a[0]), 0, 0, 0x67);
        case 'ret': return iT(0, 1, 0, 0, 0x67);
        case 'call': need(1); return pcrel(ev(a[0]), 1, 0x67, 0, 1);
        case 'tail': need(1); return pcrel(ev(a[0]), 6, 0x67, 0, 0);
        case 'la': need(2); { const r = reg(a[0]); return pcrel(ev(a[1]), r, 0x13, 0, r); }
        case 'li': { need(2); const r = reg(a[0]), v = ev(a[1]) | 0; if (n === 4) return (v >= -2048 && v < 2048) ? iT(v, 0, 0, r) : uT(v >>> 12, r, 0x37); const hi = (v + 0x800) >>> 12; return [uT(hi, r, 0x37), iT(v - (hi << 12), r, 0, r)]; }
        case 'nop': return 0x13;
        case 'mv': need(2); return iT(0, reg(a[1]), 0, reg(a[0]));
        case 'not': need(2); return iT(-1, reg(a[1]), 4, reg(a[0]));
        case 'neg': need(2); return rT(32, reg(a[1]), 0, 0, reg(a[0]));
        case 'seqz': need(2); return iT(1, reg(a[1]), 3, reg(a[0]));
        case 'snez': need(2); return rT(0, reg(a[1]), 0, 3, reg(a[0]));
        case 'sltz': need(2); return rT(0, 0, reg(a[1]), 2, reg(a[0]));
        case 'sgtz': need(2); return rT(0, reg(a[1]), 0, 2, reg(a[0]));
        case 'csrr': need(2); return iT(csr(a[1]), 0, 2, reg(a[0]), 0x73);
        case 'csrw': need(2); return iT(csr(a[0]), reg(a[1]), 1, 0, 0x73);
        case 'csrs': need(2); return iT(csr(a[0]), reg(a[1]), 2, 0, 0x73);
        case 'csrc': need(2); return iT(csr(a[0]), reg(a[1]), 3, 0, 0x73);
        case 'csrwi': need(2); return iT(csr(a[0]), ev(a[1]) & 31, 5, 0, 0x73);
        case 'csrsi': need(2); return iT(csr(a[0]), ev(a[1]) & 31, 6, 0, 0x73);
        case 'csrci': need(2); return iT(csr(a[0]), ev(a[1]) & 31, 7, 0, 0x73);
        case 'ecall': return 0x73; case 'ebreak': return 0x100073; case 'mret': return 0x30200073; case 'wfi': return 0x10500073; case 'fence': return 0x0ff0000f;
      }
      throw new AsmError(`「${op}」という命令はありません`, line);
    };
    let w = go(); if (!Array.isArray(w)) w = [w];
    return w.flatMap(v => [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24]);
  }

  const bytes = new Uint8Array(at - base), lineOf = new Map(), srcOf = new Map();
  for (const k of ['text', 'rodata', 'data', 'bss']) for (const it of secs[k]) {
    const b = it.gen(); bytes.set(b, start[k] + it.off - base);
    if (it.src) for (let i = 0; i < it.len; i += 4) { lineOf.set(start[k] + it.off + i, it.line); srcOf.set(start[k] + it.off + i, it.src); }
  }
  const symbols = {}; for (const [k, l] of labels) symbols[k] = start[l.sec] + l.off;
  return { bytes, base, symbols, lineOf, srcOf, textEnd: start.text + size.text, entry: symbols._start ?? base };
}

// ---- シミュレータ ----
class Trap { constructor(cause, tval = 0) { this.cause = cause; this.tval = tval; } }
class Machine {
  constructor(prog, opt = {}) {
    this.prog = prog; this.opt = opt;
    this.ram = new Uint8Array(MAP.RAMSIZE); this.dv = new DataView(this.ram.buffer);
    this.ram.set(prog.bytes, prog.base - MAP.RAM);
    this.x = new Int32Array(32); this.pc = prog.entry >>> 0; this.priv = 3;
    this.csr = { mstatus: 0, mie: 0, mtvec: 0, mscratch: 0, mepc: 0, mcause: 0, mtval: 0, pmpcfg0: 0, pmpaddr0: 0 };
    this.mtimecmp = [-1, -1]; this.icount = 0; this.uart = ''; this.bytesOut = []; this.input = opt.input ? [...new TextEncoder().encode(opt.input)] : [];
    this.halted = false; this.exitCode = null; this.error = null; this.fb = new Uint32Array(MAP.W * MAP.H); this.fbDirty = false;
    this.gpu = { base: 0, size: 0, head: 0, tail: 0, count: 0, ints: 0 }; this.traps = []; this.trapCount = 0; this.nested = 0; this.lastStore = null;
    if (opt.sp !== false) this.x[2] = (MAP.RAM + MAP.RAMSIZE) | 0;
    for (const [k, v] of Object.entries(opt.regs || {})) this.x[REG[k]] = v | 0;
  }
  get out() { return new TextDecoder().decode(new Uint8Array(this.bytesOut)); }
  pmp(bit) { if (this.priv === 0 && !((this.csr.pmpcfg0 & bit) && (this.csr.pmpcfg0 & 0x18))) return false; return true; }
  load(a, n, sx) {
    a >>>= 0;
    if (!this.pmp(1)) throw new Trap(5, a);
    if (a % n) throw new Trap(4, a);
    const o = a - MAP.RAM;
    if (o >= 0 && o + n <= MAP.RAMSIZE) return n === 4 ? this.dv.getInt32(o, true) : n === 2 ? (sx ? this.dv.getInt16(o, true) : this.dv.getUint16(o, true)) : (sx ? this.dv.getInt8(o) : this.ram[o]);
    if (a === MAP.UART + 5) return 0x60 | (this.input.length ? 1 : 0);
    if (a === MAP.UART) return this.input.length ? this.input.shift() : 0;
    if (a === MAP.MTIME) return this.icount | 0; if (a === MAP.MTIME + 4) return Math.floor(this.icount / 2 ** 32) | 0;
    if (a === MAP.MTIMECMP) return this.mtimecmp[0]; if (a === MAP.MTIMECMP + 4) return this.mtimecmp[1];
    if (a >= MAP.FB && a < MAP.FB + this.fb.length * 4) return this.fb[(a - MAP.FB) >> 2] | 0;
    const g = a - MAP.GPU; if (g >= 0 && g < 32) return [this.gpu.base, this.gpu.size, this.gpu.head, this.gpu.tail, 0x47505531][g >> 2] | 0;
    throw new Trap(5, a);
  }
  store(a, n, v) {
    a >>>= 0;
    if (!this.pmp(2)) throw new Trap(7, a);
    if (a % n) throw new Trap(6, a);
    const o = a - MAP.RAM;
    if (o >= 0 && o + n <= MAP.RAMSIZE) { if (n === 4) this.dv.setInt32(o, v, true); else if (n === 2) this.dv.setInt16(o, v, true); else this.ram[o] = v; this.lastStore = [a, n]; return; }
    if (a === MAP.UART) { this.bytesOut.push(v & 255); return; }
    if (a > MAP.UART && a < MAP.UART + 8) return;
    if (a === MAP.MTIMECMP) { this.mtimecmp[0] = v | 0; return; } if (a === MAP.MTIMECMP + 4) { this.mtimecmp[1] = v | 0; return; }
    if (a === MAP.EXIT) { this.halted = true; this.exitCode = (v & 0xffff) === 0x5555 ? 0 : (v >>> 16) || 1; return; }
    if (a >= MAP.FB && a < MAP.FB + this.fb.length * 4 && n === 4) { this.fb[(a - MAP.FB) >> 2] = v; this.fbDirty = true; return; }
    const g = a - MAP.GPU;
    if (g >= 0 && g < 32 && n === 4) { if (g === 0) this.gpu.base = v >>> 0; else if (g === 4) this.gpu.size = v >>> 0; else if (g === 12) { this.gpu.tail = v >>> 0; this.gpuRun(); } return; }
    throw new Trap(7, a);
  }
  gpuRun() { // リングバッファを head から tail まで処理する
    const g = this.gpu; let guard = 0;
    if (!g.size) return;
    while (g.head !== g.tail && guard++ < 4096) {
      const at = g.base - MAP.RAM + g.head * 16;
      if (at < 0 || at + 16 > MAP.RAMSIZE) break;
      const w = [0, 4, 8, 12].map(k => this.dv.getUint32(at + k, true)), op = w[0] >>> 24, color = w[0] & 0xffffff;
      if (op === 1) this.fb.fill(color); else if (op === 2) this.tri(w[1], w[2], w[3], color);
      g.count++; g.head = (g.head + 1) % g.size; this.fbDirty = true;
    }
  }
  tri(p, q, r, color) {
    const s = v => [(v << 16) >> 16, v >> 16]; let [a, b, c] = [s(p), s(q), s(r)];
    const e = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (e(a, b, c[0], c[1]) < 0) [b, c] = [c, b];
    for (let y = Math.max(0, Math.min(a[1], b[1], c[1])); y <= Math.min(MAP.H - 1, Math.max(a[1], b[1], c[1])); y++)
      for (let x = Math.max(0, Math.min(a[0], b[0], c[0])); x <= Math.min(MAP.W - 1, Math.max(a[0], b[0], c[0])); x++)
        if (e(a, b, x, y) >= 0 && e(b, c, x, y) >= 0 && e(c, a, x, y) >= 0) this.fb[y * MAP.W + x] = color;
  }
  timerPending() { const hi = Math.floor(this.icount / 2 ** 32), ch = this.mtimecmp[1] >>> 0; return hi > ch || (hi === ch && (this.icount >>> 0) >= (this.mtimecmp[0] >>> 0)); }
  readCsr(n) {
    switch (n) {
      case 0x300: return this.csr.mstatus; case 0x301: return 0x40101100; case 0x304: return this.csr.mie; case 0x305: return this.csr.mtvec; case 0x340: return this.csr.mscratch;
      case 0x341: return this.csr.mepc; case 0x342: return this.csr.mcause; case 0x343: return this.csr.mtval; case 0x344: return this.timerPending() ? 0x80 : 0;
      case 0x3a0: return this.csr.pmpcfg0; case 0x3b0: return this.csr.pmpaddr0; case 0xb00: case 0xc00: return this.icount | 0; case 0xf14: return 0;
    }
    throw new Trap(2);
  }
  writeCsr(n, v) {
    v |= 0;
    switch (n) {
      case 0x300: this.csr.mstatus = v & 0x1888; return; case 0x304: this.csr.mie = v; return; case 0x305: this.csr.mtvec = v & ~3; return; case 0x340: this.csr.mscratch = v; return;
      case 0x341: this.csr.mepc = v & ~1; return; case 0x342: this.csr.mcause = v; return; case 0x343: this.csr.mtval = v; return; case 0x344: case 0xb00: return;
      case 0x3a0: this.csr.pmpcfg0 = v; return; case 0x3b0: this.csr.pmpaddr0 = v; return;
    }
    throw new Trap(2);
  }
  enterTrap(cause, tval) {
    const names = { 0: '命令アドレスの境界違反', 1: '命令を読めない番地へのジャンプ', 2: '不正な命令', 3: 'ebreak', 4: '読み出し番地の境界違反', 5: '読み出せない番地', 6: '書き込み番地の境界違反', 7: '書き込めない番地' };
    if (!this.csr.mtvec) {
      const h = (this.pc >>> 0).toString(16);
      this.halted = true;
      if (cause === 3) { this.exitCode = 0; this.brk = true; return; }
      this.error = `${names[cause] ?? '例外 ' + cause}（pc=0x${h}${[4, 5, 6, 7].includes(cause) ? `, 番地=0x${(tval >>> 0).toString(16)}` : ''}）`;
      if (cause === 8 || cause === 11) this.error = `ecall が実行されましたが、mtvec にハンドラが設定されていません（pc=0x${h}）`;
      return;
    }
    const s = this.csr.mstatus;
    this.csr.mepc = this.pc | 0; this.csr.mcause = cause | 0; this.csr.mtval = tval | 0;
    this.csr.mstatus = (s & ~0x1888) | (s & 8 ? 0x80 : 0) | this.priv << 11;
    if (this.trapCount++ < 5000) this.traps.push({ at: this.icount, cause: cause >>> 0, pc: this.pc, priv: this.priv });
    this.priv = 3; this.pc = this.csr.mtvec >>> 0;
  }
  step() {
    if (this.halted) return;
    if ((this.csr.mie & 0x80) && (this.priv < 3 || (this.csr.mstatus & 8)) && this.timerPending()) this.enterTrap(0x80000007, 0);
    try { this.exec(); } catch (t) { if (!(t instanceof Trap)) throw t; const inside = this.priv === 3; this.enterTrap(t.cause, t.tval); if (inside && ++this.nested > 2000) { this.halted = true; this.error = 'トラップが止まりません（ハンドラの中で例外が起き続けています）'; } }
    this.icount++;
  }
  exec() {
    const pc = this.pc, o = pc - MAP.RAM, x = this.x;
    if (o < 0 || o + 4 > MAP.RAMSIZE) { if (pc === 0xfffffffe >>> 0 || pc === 0xfffffffc >>> 0) { this.halted = true; this.exitCode = 0; return; } throw new Trap(1, pc); }
    if (pc & 3) throw new Trap(0, pc);
    if (!this.pmp(4)) throw new Trap(1, pc);
    const w = this.dv.getInt32(o, true), op = w & 127, rd = w >> 7 & 31, f3 = w >> 12 & 7, a = x[w >> 15 & 31], b = x[w >> 20 & 31];
    let next = (pc + 4) >>> 0, v;
    switch (op) {
      case 0x33: v = (w >>> 25) === 1 ? this.muldiv(f3, a, b) : this.alu(f3, a, b, w >>> 30 & 1); break;
      case 0x13: { const im = w >> 20; v = this.alu(f3, a, im, f3 === 5 ? w >>> 30 & 1 : 0); break; }
      case 0x03: { const ad = a + (w >> 20) | 0; if (f3 === 3 || f3 > 5) throw new Trap(2, w); v = this.load(ad, 1 << (f3 & 3), !(f3 & 4)); break; }
      case 0x23: { if (f3 > 2) throw new Trap(2, w); const ad = a + ((w >> 25 << 5) | (w >> 7 & 31)) | 0; this.store(ad, 1 << f3, b); this.pc = next; return; }
      case 0x63: {
        let t; switch (f3) { case 0: t = a === b; break; case 1: t = a !== b; break; case 4: t = a < b; break; case 5: t = a >= b; break; case 6: t = (a >>> 0) < (b >>> 0); break; case 7: t = (a >>> 0) >= (b >>> 0); break; default: throw new Trap(2, w); }
        if (t) next = (pc + ((w >> 31 << 12) | (w << 4 & 0x800) | (w >> 20 & 0x7e0) | (w >> 7 & 0x1e))) >>> 0; this.pc = next; return;
      }
      case 0x37: v = w & 0xfffff000; break;
      case 0x17: v = pc + (w & 0xfffff000) | 0; break;
      case 0x6f: v = next; next = (pc + ((w >> 31 << 20) | (w & 0xff000) | (w >> 9 & 0x800) | (w >> 20 & 0x7fe))) >>> 0; break;
      case 0x67: v = next; next = (a + (w >> 20) & ~1) >>> 0; break;
      case 0x0f: this.pc = next; return;
      case 0x73: {
        if (f3 === 0) {
          if (w === 0x73) { if (this.opt.ecall && this.priv === 3 && !this.csr.mtvec) { this.pc = next; this.opt.ecall(this); return; } throw new Trap(this.priv === 3 ? 11 : 8); }
          if (w === 0x100073) throw new Trap(3, pc);
          if (this.priv !== 3) throw new Trap(2, w);
          if (w === 0x30200073) { const s = this.csr.mstatus; this.nested = 0; this.priv = (s >> 11 & 3) ? 3 : 0; this.csr.mstatus = (s & 0x80 ? 8 : 0) | 0x80; this.pc = this.csr.mepc >>> 0; return; }
          if (w === 0x10500073) { if (this.csr.mie & 0x80 && !this.timerPending()) { const t = (this.mtimecmp[1] >>> 0) * 2 ** 32 + (this.mtimecmp[0] >>> 0); if (t < 2 ** 50) this.icount = Math.max(this.icount, t - 1); } this.pc = next; return; }
          throw new Trap(2, w);
        }
        const n = w >>> 20; if (this.priv < (n >> 8 & 3)) throw new Trap(2, w);
        const rs1 = w >> 15 & 31, src = f3 & 4 ? rs1 : a, old = this.readCsr(n);
        if ((f3 & 3) === 1) this.writeCsr(n, src); else if (rs1) this.writeCsr(n, (f3 & 3) === 2 ? old | src : old & ~src);
        v = old; break;
      }
      default: throw new Trap(2, w);
    }
    if (rd) x[rd] = v; this.pc = next;
  }
  alu(f3, a, b, alt) { switch (f3) { case 0: return alt ? a - b | 0 : a + b | 0; case 1: return a << (b & 31); case 2: return a < b ? 1 : 0; case 3: return (a >>> 0) < (b >>> 0) ? 1 : 0; case 4: return a ^ b; case 5: return alt ? a >> (b & 31) : a >>> (b & 31); case 6: return a | b; case 7: return a & b; } }
  muldiv(f3, a, b) {
    const ua = a >>> 0, ub = b >>> 0;
    switch (f3) {
      case 0: return Math.imul(a, b); case 1: return Number(BigInt(a) * BigInt(b) >> 32n) | 0; case 2: return Number(BigInt(a) * BigInt(ub) >> 32n) | 0; case 3: return Number(BigInt(ua) * BigInt(ub) >> 32n) | 0;
      case 4: return b === 0 ? -1 : (a / b) | 0; case 5: return b === 0 ? -1 : Math.floor(ua / ub) | 0; case 6: return b === 0 ? a : (a % b) | 0; case 7: return b === 0 ? a : (ua % ub) | 0;
    }
  }
  run(max = 5e6) { const end = this.icount + max; while (!this.halted && this.icount < end) this.step(); return this; }
}

// ---- 逆アセンブル（命令の見える化に使う）----
function fields(w) {
  w >>>= 0; const op = w & 127, s = w | 0;
  const g = (hi, lo) => (w >>> lo) & (2 ** (hi - lo + 1) - 1);
  const T = { 0x33: 'R', 0x13: 'I', 0x03: 'I', 0x67: 'I', 0x73: 'I', 0x23: 'S', 0x63: 'B', 0x37: 'U', 0x17: 'U', 0x6f: 'J' }[op] ?? '?';
  const f = { R: [['funct7', 31, 25], ['rs2', 24, 20], ['rs1', 19, 15], ['funct3', 14, 12], ['rd', 11, 7], ['opcode', 6, 0]], I: [['imm[11:0]', 31, 20], ['rs1', 19, 15], ['funct3', 14, 12], ['rd', 11, 7], ['opcode', 6, 0]], S: [['imm[11:5]', 31, 25], ['rs2', 24, 20], ['rs1', 19, 15], ['funct3', 14, 12], ['imm[4:0]', 11, 7], ['opcode', 6, 0]], B: [['imm[12|10:5]', 31, 25], ['rs2', 24, 20], ['rs1', 19, 15], ['funct3', 14, 12], ['imm[4:1|11]', 11, 7], ['opcode', 6, 0]], U: [['imm[31:12]', 31, 12], ['rd', 11, 7], ['opcode', 6, 0]], J: [['imm[20|10:1|11|19:12]', 31, 12], ['rd', 11, 7], ['opcode', 6, 0]], '?': [['?', 31, 0]] }[T];
  const imm = { I: s >> 20, S: (s >> 25 << 5) | g(11, 7), B: (s >> 31 << 12) | g(7, 7) << 11 | g(30, 25) << 5 | g(11, 8) << 1, U: s & 0xfffff000, J: (s >> 31 << 20) | g(19, 12) << 12 | g(20, 20) << 11 | g(30, 21) << 1 }[T];
  return { type: T, imm, parts: f.map(([n, h, l]) => ({ name: n, hi: h, lo: l, bits: g(h, l).toString(2).padStart(h - l + 1, '0'), value: g(h, l) })) };
}
const api = { assemble, Machine, AsmError, ABI, REG, MAP, fields };
if (typeof module !== 'undefined') module.exports = api; else root.RV = api;
})(typeof self !== 'undefined' ? self : this);
