// 実験室のサンプル。Python は、これまでに作った部品を import できる
window.SAMPLES = {
py: [['自作CPUで割り算', `# 自分のアセンブラで機械語を作り、自分のCPUで動かす
from asm import assemble
from cpu import CPU
from ram import RAM

SOURCE = """
    li   a0, 1000       # 割られる数
    li   a1, 7          # 割る数
    li   a2, 0          # 商
loop:
    blt  a0, a1, done   # 引けなくなったら終わり
    sub  a0, a0, a1
    addi a2, a2, 1
    j    loop
done:
    ecall
"""

code, labels = assemble(SOURCE, 0x80000000)
ram = RAM(4096, 0x80000000)
ram.data[0:len(code)] = code
cpu = CPU(ram)
cpu.run(10000)
print("商 %d、余り %d" % (cpu.regs.read(12), cpu.regs.read(10)))
print("%d 命令かかった" % cpu.count)
`], ['マンデルブロ集合', `from fb import Framebuffer

fb = Framebuffer(160, 120)
for py in range(fb.h):
    for px in range(fb.w):
        cx, cy = px / 50 - 2.3, (py - 60) / 50
        x = y = k = 0
        while x * x + y * y < 4 and k < 40:
            x, y = x * x - y * y + cx, 2 * x * y + cy
            k += 1
        if k < 40:
            fb.pset(px, py, min(255, k * 9) << 16 | min(255, 60 + k * 6) << 8 | 90)
fb.show()
`], ['回るドーナツ', `# 自作のZバッファとシェーダで16枚描く。色と回転を変えてみよう
from fb import Framebuffer
from shader import render

fb = Framebuffer(96, 72)
for frame in range(16):
    fb.clear(0x002430)
    render(fb, frame * 0.35 / 16, 0xffb050)
    fb.show()
`], ['ゲートを数える', `# 32ビットの足し算に、NANDは何個いる?
import gates, adder

count = 0
original = gates.nand
def counting(a, b):
    global count
    count += 1
    return original(a, b)

# どのゲートも最後は nand を呼ぶので、nand だけ差し替えれば数えられる
gates.nand = counting
adder.add_bits(adder.to_bits(123456789, 32), adder.to_bits(987654321, 32))
print("NAND を", count, "回使った")
`]],
asm: [['文字を表示する', `    .data
msg: .asciz "Hello, RISC-V!\\n"
    .text
_start:
    la   a0, msg
    li   a7, 4          # 4番: 文字列を表示する
    ecall
    li   a0, 42
    li   a7, 1          # 1番: 整数を表示する
    ecall
    li   a7, 10         # 10番: 終わる
    ecall
`], ['フィボナッチ数列', `_start:
    li   s0, 0          # いまの数
    li   s1, 1          # 次の数
    li   s2, 15         # 残りの個数
loop:
    mv   a0, s0
    li   a7, 1          # 整数を表示
    ecall
    li   a0, ' '
    li   a7, 11         # 1文字を表示
    ecall
    add  t0, s0, s1
    mv   s0, s1
    mv   s1, t0
    addi s2, s2, -1
    bnez s2, loop
    li   a7, 10
    ecall
`], ['画面に模様を描く', `# 画面は 0x20000000 から、1点4バイトで 128 x 96 個並んでいる
_start:
    li   t0, 0x20000000
    li   t1, 0          # y
row:
    li   t2, 0          # x
col:
    xor  t3, t1, t2     # x と y の XOR で色を決める
    slli t4, t3, 17     # 赤
    slli t5, t3, 8      # 緑
    or   t4, t4, t5
    ori  t4, t4, 0x60   # 青は一定
    sw   t4, 0(t0)
    addi t0, t0, 4
    addi t2, t2, 1
    li   t6, 128
    blt  t2, t6, col
    addi t1, t1, 1
    li   t6, 96
    blt  t1, t6, row
    ebreak
`]],
v: [['カウンタ', `module counter(input clk, input rst, output reg [3:0] q, output carry);
  assign carry = (q == 4'd9);      // 9 の次に桁上がり
  always @(posedge clk) begin
    if (rst || carry) q <= 4'd0;
    else              q <= q + 4'd1;
  end
endmodule
`, `# set 名前=値 ... は入力を変える。tick 数 はクロックを進める
set rst=1
tick 1
set rst=0
tick 14
`], ['往復するLED', `module chaser(input clk, input rst, output reg [7:0] led);
  reg left;
  always @(posedge clk) begin
    if (rst) begin
      led  <= 8'b0000_0001;
      left <= 1'b1;
    end else if (left) begin
      led <= led << 1;
      if (led[6]) left <= 1'b0;
    end else begin
      led <= led >> 1;
      if (led[1]) left <= 1'b1;
    end
  end
endmodule
`, `set rst=1
tick 1
set rst=0
tick 18
`]],
c: [['素数', `// あなたのコンパイラで翻訳され、あなたのOSの上で動く
int putnum(int n) {
  if (n >= 10) putnum(n / 10);
  putc('0' + n % 10);
}

int is_prime(int n) {
  int d = 2;
  while (d * d <= n) {
    if (n % d == 0) return 0;
    d = d + 1;
  }
  return n > 1;
}

int main() {
  int n = 0;
  while (n < 100) {
    if (is_prime(n)) { putnum(n); putc(' '); }
    n = n + 1;
  }
  putc('\\n');
}
`], ['GPUで扇を描く', `int at(int x, int y) { return y * 65536 + x; }

int main() {
  int x = 40 * 256;      // 半径40の円を、足し算と割り算だけで回る
  int y = 0;
  int i = 0;
  clear(0x002430);
  while (i < 24) {
    int px = x;
    int py = y;
    x = x - y / 4;
    y = y + x / 4;
    tri((255 - i * 8) * 65536 + (60 + i * 7) * 256 + 80,
        at(64, 48), at(64 + px / 256, 48 + py / 256), at(64 + x / 256, 48 + y / 256));
    flush();
    i = i + 1;
  }
  puts("24枚の三角形\\n");
}
`], ['おうむ返し', `int main() {
  int c = getc();
  puts("打った文字を、逆順で返します\\n");
  echo_back(c);
  putc('\\n');
}

// 文字は「キー入力」の欄から届く。自分を呼び出し、戻るときに表示すると、逆順になる
int echo_back(int c) {
  if (c < 0 || c == '\\n') return 0;
  echo_back(getc());
  putc(c);
}
`, null, 'computer\\n']],
};
