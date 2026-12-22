@@goal ディスクからOSを組み立て、あなたのコンピュータの電源を入れます。
@@body
最後のレッスンです。新しい理論はありません。37個の部品を、順につなぐだけです。

{{w:boot}}

## 電源が入ると

1. **ファームウェア**が動き出す。このレッスンで書く `firmware.py` です
2. ディスクのファイルシステムを読み、OSのソースコードを見つける
3. シェルとデモのCを、あなたの**コンパイラ**でアセンブリに変える
4. 全部を、あなたの**アセンブラ**で機械語に変え、メモリに置く
5. CPUの電源を入れる。`_start` から、カーネルが目を覚ます
6. カーネルがプロセスを2つ作り、ユーザーモードに降りる

本物のコンピュータは、毎回OSを翻訳したりはしません。できあがった機械語がディスクに入っています。ここでは、全部の部品が本当に自分のものだと確かめるために、毎回ソースから作ります。

## 2つのプログラムが、同時に動く

`shell.c` は、前のレッスンで書いたもの。`demo.c` は、GPUで立体を回し続けるプログラムです。CPUは1つ。タイマー割り込みが2000命令ごとに割って入り、2つを交代させます。

シェルで `calc` を打っている間も、立体は回り続けます。その様子を見たとき、割り込み、コンテキスト、スケジューラ、システムコール、GPUドライバ、コンパイラが、一度に全部動いています。
@@deep 三角関数なしで、円を描く
`demo.c` は、小数もsinも使わずに立体を回します。使っているのは、この2行だけです。

```c
x = x - z / 16;
z = z + x / 16;
```

1行めで変わったxを、2行めですぐ使うのがコツです。そうすると、点が円（正確には、ごくわずかにつぶれた楕円）の上を回り続け、外へも内へもずれていきません。1972年のMITの技術メモ「HAKMEM」に、マーヴィン・ミンスキーの方法として載っています。
@@deep このマシンに入っていない部品
正直に書いておきます。パイプライン、キャッシュ、仮想メモリ、Zバッファ、SIMT、それにVerilogで書いたCPUは、単体の部品として作り、このマシンには載せていません。載せなくても正しく動くからです。どれも、**速くするため**か**安全にするため**の部品で、計算の結果は変えません。

載せてみたい人への道しるべです。

- **仮想メモリ**: `Bus` とCPUの間に `MMU` をはさみ、`satp` という制御レジスタが0でないときだけ変換します。プロセスごとに表を作り、交代のときに `satp` を切り替えます
- **キャッシュ**: `Bus.load` の手前に置けば、命中率を測れます。装置の番地は、キャッシュしてはいけません
- **ファイルを読むシステムコール**: ディスクを装置としてバスにつなぎ、`fs.py` をCで書き直します。カーネルの、次の大きな一歩です
@@deep ここから先へ
**手元のパソコンで動かす。** 右上の「コードをコピー」で `uart.s` などを取り出し、RISC-V用のツールとQEMUを入れれば、同じカーネルがQEMUの `virt` マシンで動きます。GPUの番地はこのコース独自なので、画面に描く部分だけは動きません。

```
clang --target=riscv32 -march=rv32im_zicsr -mabi=ilp32 -nostdlib -static \
  -fuse-ld=lld -Wl,-Ttext=0x80000000 -Wl,-e,_start -o kernel kernel.s
qemu-system-riscv32 -M virt -nographic -bios none -kernel kernel
```

QEMUを終わらせるには、Ctrl+Aを押してからXを押します。

**本物のチップで動かす。** 第3部のVerilogは、FPGAという書き換え可能なチップに、無料のツール（YosysとnextPNR）で書き込めます。数千円の開発ボードで、自分のCPUがLEDを光らせます。

**本物のOSを読む。** MITの教材用OS「xv6」は、RISC-Vで動く、約1万行の小さなUNIXです。ここまで来たあなたなら、`trampoline.S` も `proc.c` も、見覚えのある形をしているはずです。
@@task
`firmware.py` の `build` と `boot` を完成させてください。

1. `build(fs)`: `/boot` の `KERNEL` のファイルと `/lib/start.s` を読み、`/src` の2つのCを**つなげて1回で**翻訳し、全部をつないで `assemble` する。`(機械語, ラベルの辞書)` を返す
2. `boot(fs)`: `build` して、`Machine` を作り、機械語を置き、`_start` から始められる状態にして返す

できたら「電源を入れる」を押してください。
@@code
from fs import FS, Disk
from codegen import compile_c
from asm import assemble
from bus import Machine

KERNEL = ["uart.s", "gpu.s", "trap.s", "syscall.s", "sched.s"]

# カーネルの入口と、アプリ用の小さなライブラリ
START = """
.text
_start:
    la   sp, boot_stack
    call gpu_init
    la   a0, banner
    call uart_puts
    la   a0, shell_start          # プロセス0: シェル
    la   a1, shell_stack
    call proc_create
    la   a0, demo_start           # プロセス1: デモ
    la   a1, demo_stack
    call proc_create
    li   a0, 0
    call proc_ctx
    mv   s0, a0
    call trap_init
    call timer_next
    li   t0, 0x80
    csrw mie, t0
    mv   a0, s0
    j    user_start
shell_start:
    call main
    j    power_button
demo_start:
    call demo
exit:  li a7, 7
    ecall
power_button:                     # シェルが終わったら、デモも道連れに電源を切る
    li   t0, 0x100000
    li   t1, 0x5555
    sw   t1, 0(t0)
    j    .
putc:  li a7, 1
    ecall
    ret
getc:  li a7, 2
    ecall
    ret
time:  li a7, 3
    ecall
    ret
clear: li a7, 4
    ecall
    ret
tri:   li a7, 5
    ecall
    ret
flush: li a7, 6
    ecall
    ret
yield: li a7, 8
    ecall
    ret
puts:
    mv   t1, a0
1:  lbu  a0, 0(t1)
    beqz a0, 2f
    li   a7, 1
    ecall
    addi t1, t1, 1
    j    1b
2:  ret
.section .rodata
banner: .asciz "isseki OS: 2 processes on 1 CPU\\n"
.bss
.align 4
.space 1024
boot_stack:
.space 4096
shell_stack:
.space 4096
demo_stack:
.text
"""

DEMO = """
int pt(int x, int y) { return y * 65536 + x; }

// 四角すいの側面を1枚描く。裏を向いていたら描かない
int face(int ax, int az, int bx, int bz, int on) {
  int x0 = 42 + ax / 256;
  int y0 = 66 + az / 700;
  int x1 = 42 + bx / 256;
  int y1 = 66 + bz / 700;
  if ((x1 - x0) * (14 - y0) - (y1 - y0) * (42 - x0) >= 0) return 0;
  int light = 190 - (ax + bx) / 180;        // 左から光が当たる
  int color = 0x003848;                     // on が 0 なら、背景の色で消す
  if (on) color = light * 65536 + (light * 3 / 4) * 256 + 0x40;
  tri(color, pt(42, 14), pt(x0, y0), pt(x1, y1));
  return 1;
}

int pyramid(int x, int z, int on) {
  face(x, z, -z, x, on);
  face(-z, x, -x, -z, on);
  face(-x, -z, z, -x, on);
  face(z, -x, x, z, on);
}

int demo() {
  int x = 8000;
  int z = 0;
  int last = time();
  clear(0x003848);
  while (1) {
    pyramid(x, z, 0);
    x = x - z / 16;
    z = z + x / 16;
    pyramid(x, z, 1);
    flush();
    while (time() - last < 6000) yield();
    last = time();
  }
}
"""

def make_disk():
    """これまでに作ったファイルを、ディスクに書き込む"""
    fs = FS(Disk()).format()
    for d in ("/boot", "/lib", "/src"):
        fs.mkdir(d)
    for name in KERNEL:
        fs.write("/boot/" + name, open(name).read().encode())
    fs.write("/lib/start.s", START.encode())
    fs.write("/src/shell.c", open("shell.c").read().encode())
    fs.write("/src/demo.c", DEMO.encode())
    return fs

def build(fs):
    """ディスクのソースから、メモリに置く機械語を作る"""
<<<
    # TODO: fs.read(パス).decode() で読む
    # TODO: C は compile_c(shell + demo) で、まとめて翻訳する
    return b"", {}
===
    parts = [fs.read("/boot/" + name).decode() for name in KERNEL]
    parts.append(fs.read("/lib/start.s").decode())
    c = fs.read("/src/shell.c").decode() + fs.read("/src/demo.c").decode()
    parts.append(compile_c(c))
    return assemble("\n".join(parts))
>>>

def boot(fs):
    """電源を入れた直後の Machine を返す"""
<<<
    return Machine()              # TODO
===
    code, labels = build(fs)
    m = Machine()
    m.load(code, labels["_start"])
    return m
>>>

if __name__ == "__main__":
    fs = make_disk()
    fs.tree()
    m = boot(fs)
    print("---- 電源オン ----")
    m.type("help\ncalc\n12+30*2\ndraw\nexit\n")
    n = m.run(400000)
    print(m.take_output())
    print("---- %d 命令、割り込みとシステムコール %d 回、GPU %d フレーム ----" % (n, m.cpu.traps, m.gpu.frames))
    m.fb.show()
@@tests
from harness import test, eq, ok
from firmware import *

@test("ディスクから機械語を作る")
def _():
    code, labels = build(make_disk())
    ok(len(code) > 4000, "機械語が小さすぎます（%d バイト）" % len(code))
    for name in ("_start", "trap_entry", "schedule", "main", "demo"):
        ok(name in labels, "%s が見つかりません。読み忘れたファイルはありませんか" % name)

@test("ディスクの中身を変えると、起動するものも変わる")
def _():
    fs = make_disk()
    fs.write("/src/shell.c", b'int main() { puts("hi from disk\\n"); }')
    m = boot(fs)
    m.run(60000)
    ok("hi from disk" in m.take_output(), "/src/shell.c を差し替えたのに、出力が変わりません")
    ok(m.bus.off, "main が終わっても電源が切れません")

@test("カーネルが起動し、シェルが出る")
def _():
    m = boot(make_disk())
    m.run(60000)
    out = m.take_output()
    ok("isseki OS" in out, "カーネルの起動メッセージが出ません（出力: %r）" % out[:80])
    ok("$ " in out, "シェルのプロンプトが出ません（出力: %r）" % out[-80:])

@test("立体が回り続ける間に、シェルが答える")
def _():
    m = boot(make_disk())
    m.run(60000)
    before = m.gpu.frames
    m.type("calc\n12+30*2\n")
    m.run(80000)
    ok("= 72" in m.take_output(), "calc の答えが出ません")
    ok(m.gpu.frames > before + 3, "シェルが動いている間、デモが止まっています")
    ok(m.fb.get(42, 40) != 0x003848, "立体が画面に見えません")

@test("exit で電源が切れる")
def _():
    m = boot(make_disk())
    m.type("exit\n")
    m.run(200000)
    ok(m.bus.off, "電源が切れません")
@@hint
カーネルは `[fs.read("/boot/" + name).decode() for name in KERNEL]` で全部読めます。それに `/lib/start.s` と、`compile_c` の結果を足して、`"\n".join(...)` でつなぎます。
@@hint
2つのCを別々に翻訳すると、どちらにも `.L1` や `.Lstr0` というラベルができて、ぶつかります。ソースを文字列のままつなげてから、`compile_c` を1回だけ呼びます。
@@hint
`boot` は、`m = Machine()`、`m.load(code, labels["_start"])`、`return m` の3行です。
@@quiz
シェルで `calc` を打っている最中に、立体が少しだけ遅くなりました。いちばんもっともらしい理由は、どれですか？
- [x] シェルが計算や表示にCPU時間を使い、その分デモの順番が遅く回ってくるから
- [ ] GPUが、文字の表示にも使われるから
- [ ] システムコールの間、時計が止まるから
> CPUは1つなので、時間は分け合うしかありません。シェルがキーを待つ間は、すぐに `yield` で譲るので、デモはほとんど全部の時間を使えます。
