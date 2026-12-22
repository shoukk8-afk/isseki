// コースの構成。1 レッスン = 1 部品。content/<id>.md に本文がある。
(function (root) {
const PARTS = [
  { id: 'logic', name: '論理回路', lead: 'トランジスタ1個から、足し算と記憶ができる回路まで', lessons: [
    ['nand', 'トランジスタとNAND', 'nand.py', 'py', 20], ['gates', 'NANDから全部のゲート', 'gates.py', 'py', 30], ['adder', '2進数と加算器', 'adder.py', 'py', 35], ['signed', '負の数と引き算', 'signed.py', 'py', 30],
    ['alu', '演算装置 ALU', 'alu.py', 'py', 45], ['latch', '記憶する回路', 'latch.py', 'py', 40], ['ram', 'メモリとレジスタファイル', 'ram.py', 'py', 40]] },
  { id: 'cpu', name: 'CPU', lead: 'RISC-Vの機械語を読み書きし、それを実行する装置を作る', lessons: [
    ['asm1', 'はじめてのアセンブリ', 'first.s', 'asm', 30], ['asm2', 'メモリと繰り返し', 'loop.s', 'asm', 35], ['asm3', '関数とスタック', 'func.s', 'asm', 45], ['decoder', '命令デコーダ', 'decoder.py', 'py', 45],
    ['cpu', 'CPUを組み立てる', 'cpu.py', 'py', 60], ['pipeline', 'パイプラインとハザード', 'pipeline.py', 'py', 45], ['cache', 'キャッシュ', 'cache.py', 'py', 45]] },
  { id: 'hdl', name: 'Verilog', lead: '同じ回路を、チップ工場とFPGAに渡せる言語で書く', lessons: [
    ['valu', 'VerilogでALU', 'alu.v', 'v', 40], ['vseq', 'クロックと順序回路', 'uart_tx.v', 'v', 45], ['vcpu', 'VerilogでCPU', 'cpu.v', 'v', 75]] },
  { id: 'lang', name: '言語処理系', lead: 'アセンブラとCコンパイラを自分で書き、自分のCPUで動かす', lessons: [
    ['encode', '命令を32ビットに詰める', 'encode.py', 'py', 40], ['asm', '2パスアセンブラ', 'asm.py', 'py', 55], ['lexer', '字句解析', 'lexer.py', 'py', 35], ['parser', '構文解析', 'parser.py', 'py', 55], ['codegen', 'コード生成', 'codegen.py', 'py', 70]] },
  { id: 'gpu', name: 'GPU', lead: '点を打つところから、陰影のついた3D、並列実行ユニットまで', lessons: [
    ['fb', 'フレームバッファと線', 'fb.py', 'py', 35], ['raster', '三角形を塗る', 'raster.py', 'py', 45], ['transform', '3Dを2Dに写す', 'transform.py', 'py', 45], ['shader', 'Zバッファとシェーダ', 'shader.py', 'py', 50], ['simt', '何千ものスレッドを同時に', 'simt.py', 'py', 50], ['gpudrv', 'GPUドライバ', 'gpu.s', 'asm', 45]] },
  { id: 'os', name: 'OS', lead: '起動、割り込み、システムコール、マルチタスク、ファイル、シェル', lessons: [
    ['boot', '裸のマシンで文字を出す', 'uart.s', 'asm', 40], ['traphw', 'トラップのハードウェア', 'trap.py', 'py', 50], ['trapsw', '割り込みハンドラ', 'trap.s', 'asm', 55], ['syscall', 'システムコール', 'syscall.s', 'asm', 50],
    ['sched', 'マルチタスク', 'sched.s', 'asm', 60], ['mmu', '仮想メモリ', 'mmu.py', 'py', 55], ['fs', 'ファイルシステム', 'fs.py', 'py', 60], ['shell', 'Cでシェルを書く', 'shell.c', 'c', 45]] },
  { id: 'power', name: '起動', lead: '作った部品をすべて1枚の基板に載せて、電源を入れる', lessons: [
    ['bus', 'バスで全部をつなぐ', 'bus.py', 'py', 45], ['poweron', '電源投入', 'firmware.py', 'py', 60]] },
];
const LESSONS = []; let n = 0;
for (const p of PARTS) p.lessons = p.lessons.map(([id, title, file, lang, min]) => { const l = { id, title, file, lang, min, n: ++n, part: p }; LESSONS.push(l); return l; });
const LANG = { py: 'Python', asm: 'RISC-Vアセンブリ', v: 'Verilog', c: 'C' };
const api = { PARTS, LESSONS, LANG, byId: Object.fromEntries(LESSONS.map(l => [l.id, l])), byFile: Object.fromEntries(LESSONS.map(l => [l.file, l])) };
if (typeof module !== 'undefined') module.exports = api; else root.COURSE = api;
})(typeof self !== 'undefined' ? self : this);
