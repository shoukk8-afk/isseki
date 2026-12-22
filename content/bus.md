@@goal CPU、メモリ、GPU、時計、通信装置を1本のバスにつなぎ、1台のコンピュータにします。
@@body
部品は、もうそろっています。足りないのは**配線**です。

CPUにできるのは「番地を指定して読み書きする」ことだけでした。バスの仕事は、番地を見て、どの部品への用事かを判断し、取り次ぐことです。

{{w:bus}}

## メモリマップ

このマシンの番地の割り当てです。GPUと画面のほかは、QEMUの `virt` という仮想マシンに合わせてあります。だから、あなたのカーネルは、ここだけでなくQEMUの上でも動きます。

| 番地 | つながっているもの |
|---|---|
| 0x00100000 | 電源（0x5555を書くと切れる） |
| 0x02004000、+4 | MTIMECMP: この時刻になったら割り込む |
| 0x0200BFF8、+4 | MTIME: いまの時刻 |
| 0x10000000 | UART: 書くと1文字送り、読むと1文字受け取る |
| 0x10000005 | UARTの状態: ビット0 = 届いている、ビット5 = 送れる |
| 0x20000000〜 | 画面。1点4バイト、128 × 96 |
| 0x30000000〜 | GPU: BASE、SIZE、HEAD、TAIL |
| 0x80000000〜 | メモリ |

どこにもつながっていない番地を使ったら、`BusError` です。CPUがそれをトラップに変え、OSがそのプログラムを終わらせます。鎖が全部つながりました。

## GPUを組み立てる

`GPU` は、CPUがTAILに書いた瞬間に動きます。HEADがTAILに追いつくまで、メモリからコマンドを4ワードずつ読み、第5部で作った `triangle` で塗ります。

CPUを通さずに、装置が直接メモリを読むことを**DMA**といいます。CPUがコマンドを1つずつ手渡すより、ずっと速くなります。
@@deep 本物のバスは、線ではなくなった
昔のパソコンでは、文字どおり同じ電線に全部の部品がぶら下がり、1度に1組しか話せませんでした。速くするには線を増やすしかなく、線が増えるほど、信号の到着のずれが問題になりました。

いまのPCI Expressは、部品ごとに専用の線を持ち、少ない本数で高速に送る、ネットワークのような仕組みです。番地と読み書きの要求を小さな包みに入れて送り、返事も包みで届きます。それでも、ソフトウェアから見える姿は、このレッスンと同じ「番地に書くと、装置が動く」のままです。
@@task
`bus.py` を完成させてください。

1. `GPU.doorbell(tail)`: HEADがTAILに追いつくまで、コマンドを処理する
2. `Bus.load` と `Bus.store`: 番地を見て、取り次ぐ。UARTで受け取る文字がないときは0を返す
3. `Machine.run(limit)`: 電源が切れるか、`limit` 回になるまで、CPUを進める

時計は、CPUが実行した命令の数（`self.cpu.count`）で代用します。MTIMECMPに書かれた値は `self.cpu.timer_at` に入れてください。
@@code
from ram import RAM, BusError
from trap import TrapCPU
from fb import Framebuffer
from raster import triangle

RAM_BASE, FB_BASE, GPU_BASE = 0x80000000, 0x20000000, 0x30000000
UART, POWER, MTIMECMP, MTIME = 0x10000000, 0x00100000, 0x02004000, 0x0200bff8

class GPU:
    """メモリのリングバッファからコマンドを読んで、画面に描く"""
    def __init__(self, ram, fb):
        self.ram, self.fb = ram, fb
        self.regs = [0, 0, 0, 0]           # BASE, SIZE, HEAD, TAIL
        self.frames = 0                    # ドアベルの回数

    def doorbell(self, tail):
        self.regs[3] = tail
        self.frames += 1
        base, size = self.regs[0], self.regs[1]
<<<
        # TODO: HEAD (self.regs[2]) が tail と違う間、base + HEAD * 16 から4ワード読む
        # TODO: 先頭ワードの上8ビットが 1 なら全体を塗り、2 なら三角形。HEAD を進める
===
        while self.regs[2] != tail:
            at = base + self.regs[2] * 16
            w = [self.ram.load(at + 4 * i, 4) for i in range(4)]
            color = w[0] & 0xffffff
            if w[0] >> 24 == 1:
                self.fb.clear(color)
            elif w[0] >> 24 == 2:
                p = [(v & 0xffff, v >> 16) for v in w[1:]]
                triangle(self.fb, p[0], p[1], p[2], color)
            self.regs[2] = (self.regs[2] + 1) % size
>>>

class Bus:
    def __init__(self, ram, fb, gpu):
        self.ram, self.fb, self.gpu = ram, fb, gpu
        self.cpu = None                    # あとで Machine がつなぐ
        self.keys = []                     # まだ読まれていないキー入力
        self.out = bytearray()             # UART に送られた文字
        self.off = False                   # 電源が切れたか

    def load(self, addr, size):
        if addr >= RAM_BASE:               # いちばん多いので、最初に調べる
            return self.ram.load(addr, size)
<<<
        # TODO: UART と UART+5、MTIME と MTIME+4、GPU のレジスタ、画面
===
        if addr == UART:
            return self.keys.pop(0) if self.keys else 0
        if addr == UART + 5:
            return 0x60 | (1 if self.keys else 0)
        if addr == MTIME:
            return self.cpu.count & 0xffffffff
        if addr == MTIME + 4:
            return self.cpu.count >> 32
        if GPU_BASE <= addr < GPU_BASE + 16:
            return self.gpu.regs[(addr - GPU_BASE) >> 2]
        i = (addr - FB_BASE) >> 2
        if 0 <= i < self.fb.w * self.fb.h:
            return self.fb.get(i % self.fb.w, i // self.fb.w)
>>>
        raise BusError("0x%08x には何もつながっていません" % addr)

    def store(self, addr, size, value):
        if addr >= RAM_BASE:
            self.ram.store(addr, size, value)
<<<
        # TODO: UART、MTIMECMP と +4、GPU のレジスタ（TAIL ならドアベル）、画面、電源
===
        elif addr == UART:
            self.out.append(value & 255)
        elif addr == MTIMECMP:
            self.cpu.timer_at = self.cpu.timer_at >> 32 << 32 | value
        elif addr == MTIMECMP + 4:
            self.cpu.timer_at = value << 32 | self.cpu.timer_at & 0xffffffff
        elif addr == GPU_BASE + 12:
            self.gpu.doorbell(value)
        elif GPU_BASE <= addr < GPU_BASE + 8:
            self.gpu.regs[(addr - GPU_BASE) >> 2] = value
        elif 0 <= (addr - FB_BASE) >> 2 < self.fb.w * self.fb.h:
            i = (addr - FB_BASE) >> 2
            self.fb.pset(i % self.fb.w, i // self.fb.w, value)
        elif addr == POWER:
            self.off = value == 0x5555
>>>
        else:
            raise BusError("0x%08x には何もつながっていません" % addr)

class Machine:
    """基板。全部の部品を載せて、つなぐ"""
    def __init__(self, ram_size=128 * 1024):
        self.ram = RAM(ram_size, RAM_BASE)
        self.fb = Framebuffer()
        self.gpu = GPU(self.ram, self.fb)
        self.bus = Bus(self.ram, self.fb, self.gpu)
        self.cpu = TrapCPU(self.bus, RAM_BASE)
        self.bus.cpu = self.cpu

    def load(self, code, entry=RAM_BASE):
        """機械語をメモリの先頭に置き、entry から始める"""
        self.ram.data[0:len(code)] = code
        self.cpu.pc = entry

    def type(self, text):
        """キーボードを打つ"""
        self.bus.keys.extend(text.encode())

    def run(self, limit):
        """電源が切れるか、limit 命令に達するまで動かす。実行した命令の数を返す"""
<<<
        return 0                           # TODO
===
        bus, step, n = self.bus, self.cpu.step, 0
        while n < limit and not bus.off:
            step()
            n += 1
        return n
>>>

    def take_output(self):
        s = bytes(self.bus.out)
        self.bus.out = bytearray()
        return s.decode()

if __name__ == "__main__":
    from asm import assemble
    source = open("uart.s").read() + open("gpu.s").read() + """
_start:
    la   sp, stack
    la   a0, hello
    call uart_puts
    call gpu_init
    li   a0, 0x003848
    call gpu_clear
    li   a0, 0xffd060
    li   a1, 0x000a0040          # y=10, x=64
    li   a2, 0x00500014          # y=80, x=20
    li   a3, 0x0050006c          # y=80, x=108
    call gpu_tri
    call gpu_flush
    li   t0, 0x100000
    li   t1, 0x5555
    sw   t1, 0(t0)
    j    .
.data
hello: .asciz "all parts connected\\n"
.bss
.align 4
.space 512
stack:
"""
    code, labels = assemble(source)
    m = Machine()
    m.load(code, labels["_start"])
    n = m.run(20000)
    print(m.take_output(), end="")
    print("%d 命令で電源が切れました" % n)
    m.fb.show()
@@tests
from harness import test, eq, eqx, ok, raises
from bus import *

@test("UART: 送る、受け取る、状態を見る")
def _():
    m = Machine()
    m.bus.store(UART, 1, ord("h"))
    m.bus.store(UART, 1, ord("i"))
    eq(m.take_output(), "hi", "送られた文字")
    eq(m.bus.load(UART + 5, 1) & 0x21, 0x20, "何も届いていないときの状態")
    m.type("ab")
    eq(m.bus.load(UART + 5, 1) & 0x21, 0x21, "届いているときの状態")
    eq([m.bus.load(UART, 1), m.bus.load(UART, 1), m.bus.load(UART, 1)], [97, 98, 0], "3回読んだ結果")

@test("時計は CPU の命令数、予約は timer_at へ")
def _():
    m = Machine()
    m.cpu.count = (3 << 32) + 1234
    eq((m.bus.load(MTIME, 4), m.bus.load(MTIME + 4, 4)), (1234, 3), "MTIME の下と上")
    m.bus.store(MTIMECMP + 4, 4, 0xffffffff)
    m.bus.store(MTIMECMP, 4, 5000)
    m.bus.store(MTIMECMP + 4, 4, 2)
    eq(m.cpu.timer_at, (2 << 32) + 5000, "timer_at")

@test("画面の番地")
def _():
    m = Machine()
    m.bus.store(FB_BASE + 4 * (128 * 10 + 5), 4, 0xff8040)
    eqx(m.fb.get(5, 10), 0xff8040, "(5, 10) の色")
    eqx(m.bus.load(FB_BASE + 4 * (128 * 10 + 5), 4), 0xff8040, "読み戻した色")

@test("GPU がリングを処理し、端から先頭に戻る")
def _():
    m = Machine()
    ring = RAM_BASE + 0x1000
    m.bus.store(GPU_BASE, 4, ring)
    m.bus.store(GPU_BASE + 4, 4, 4)
    def put(i, *w):
        for k in range(4):
            m.bus.store(ring + 16 * i + 4 * k, 4, w[k] if k < len(w) else 0)
    put(0, 0x01000011)
    put(1, 0x02ff0000, 5 << 16 | 5, 5 << 16 | 40, 40 << 16 | 5)
    eqx(m.fb.get(100, 90), 0, "ドアベルの前")
    m.bus.store(GPU_BASE + 12, 4, 2)
    eqx(m.fb.get(100, 90), 0x11, "塗ったあとの隅")
    eqx(m.fb.get(10, 10), 0xff0000, "三角形の中")
    eq(m.bus.load(GPU_BASE + 8, 4), 2, "HEAD")
    put(2, 0x01000022)
    put(3, 0x01000033)
    put(0, 0x01000044)
    m.bus.store(GPU_BASE + 12, 4, 1)
    eqx(m.fb.get(0, 0), 0x44, "1周したあとの色")
    eq(m.bus.load(GPU_BASE + 8, 4), 1, "1周したあとの HEAD")

@test("つながっていない番地は BusError")
def _():
    m = Machine()
    raises(BusError, lambda: m.bus.load(0x40000000, 4), "0x40000000 の読み込み")
    raises(BusError, lambda: m.bus.store(0, 4, 1), "0番地への書き込み")

@test("run は、電源が切れたら止まる")
def _():
    from asm import assemble
    m = Machine()
    code, _ = assemble("li t0, 0x100000\nli t1, 0x5555\nnop\nsw t1, 0(t0)\nj .")
    m.load(code)
    n = m.run(1000)
    ok(m.bus.off, "電源が切れていません")
    ok(n < 10, "電源が切れたあとも動き続けています（%d 命令）" % n)
    m2 = Machine()
    code, _ = assemble("j .")
    m2.load(code)
    eq(m2.run(50), 50, "limit に 50 を渡したときの戻り値")

@test("あなたのカーネルが、このマシンで割り込みを受ける")
def _():
    from asm import assemble
    src = open("uart.s").read() + open("trap.s").read() + """
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    call timer_next
    li t0, 0x80
    csrw mie, t0
    csrsi mstatus, 8
    j .
trap_handler:
    li a0, 'T'
    call uart_putc
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
    j .
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
"""
    code, labels = assemble(src)
    m = Machine()
    m.load(code, labels["_start"])
    m.run(10000)
    eq(m.take_output(), "T", "出力")
@@hint
`doorbell` は `while self.regs[2] != tail:` のループです。コマンドの場所は `base + self.regs[2] * 16`。頂点の1ワードからは `(v & 0xffff, v >> 16)` で (x, y) を取り出します。最後に `self.regs[2] = (self.regs[2] + 1) % size`。
@@hint
`load` では、`addr == UART` なら `self.keys.pop(0) if self.keys else 0`、`addr == UART + 5` なら `0x60 | (1 if self.keys else 0)` を返します。
@@hint
MTIMECMPの下だけを書き換えるには、`self.cpu.timer_at >> 32 << 32 | value`。上だけなら `value << 32 | self.cpu.timer_at & 0xffffffff` です。
@@quiz
アプリが、画面の番地0x20000000に直接書き込みました。このマシンでは、何が起きますか？
- [ ] BusErrorになり、アプリが終わる
- [x] 書けてしまう。PMPで全部の番地を許可しているから
- [ ] ユーザーモードなので、CPUが自動で止める
> ユーザーモードで禁じられるのは、特権命令です。番地を守るのは、PMPや仮想メモリの役目です。このカーネルは簡単にするためPMPで全体を許可しているので、直接書けてしまいます。本物のOSは、装置の番地をアプリから見えないようにします。
