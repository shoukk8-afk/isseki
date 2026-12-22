@@goal これまでの部品をつないで、本物の機械語が動くCPUを完成させます。
@@body
部品がそろいました。ALU、レジスタファイル、メモリ、命令デコーダ。これをつなぐと、CPUになります。

## CPUがしていることは、4つの繰り返し

1. **フェッチ**: PC（プログラムカウンタ）が指す番地から、命令を4バイト読む
2. **デコード**: 命令を項目に分ける
3. **実行**: ALUで計算する。メモリの読み書きもここで行う
4. **書き戻し**: 結果をレジスタに書き、PCを次の命令へ進める

電源が入っている間、CPUはこれだけを続けます。OSもゲームもブラウザも、この繰り返しの上に載っています。

{{w:datapath}}

## 命令の種類ごとに、何をするか

| 命令 | レジスタに書く値 | 次のPC |
|---|---|---|
| R形式の計算 | alu(rs1, rs2) | pc + 4 |
| I形式の計算 | alu(rs1, imm) | pc + 4 |
| load | メモリ[rs1 + imm] | pc + 4 |
| store | （書かない） | pc + 4 |
| branch | （書かない） | 条件が真なら pc + imm |
| jal | pc + 4 | pc + imm |
| jalr | pc + 4 | (rs1 + imm) の最下位ビットを0にした値 |
| lui | imm | pc + 4 |
| auipc | pc + imm | pc + 4 |

`jal` と `jalr` がレジスタに書く `pc + 4` は、関数から帰る番地です。`call` と `ret` は、この2つの命令でできています。

## ALUの演算を選ぶ

計算の種類は `f3`（3ビット）で決まります。ただし、同じ番号を2つの演算が共有している場所が2か所あります。区別は、命令の30ビット目（`f7` の `0x20`）で行います。

| f3 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| f7=0 | add | sll | slt | sltu | xor | srl | or | and |
| f7=0x20 | sub | | | | | sra | | |

落とし穴が1つあります。`addi` には30ビット目に即値の一部が入っています。`addi a0, a0, -1` を「引き算」と間違えないように、**I形式でf7を見てよいのは、f3が5（右シフト）のときだけ**です。

## CPUは「バス」としか話さない

このCPUは、`bus.load(番地, バイト数)` と `bus.store(...)` を呼ぶだけです。その先にあるのがRAMなのか画面なのかを知りません。この割り切りのおかげで、最後のレッスンで画面やGPUをつなぐとき、**CPUのコードを1行も変えずに済みます**。
@@deep マイクロアーキテクチャという自由
命令セット（ISA）は「何ができるか」を決めますが、「どう作るか」は決めません。同じRISC-Vのプログラムが、1命令ずつ順に実行する小さなCPUでも、数百の命令を先回りして並べ替えながら実行する大きなCPUでも、同じ結果になります。作り方のほうをマイクロアーキテクチャと呼びます。

IBMは1964年のSystem/360で、性能も値段も違う複数の機種に同じ命令セットを持たせました。ソフトウェアを買い替えずに上位機種へ移れる、という考え方は、ここから広まりました。
@@task
`cpu.py` の `execute` を完成させてください。掛け算と割り算（M拡張）の `muldiv` と、`ecall` を受け取る `system` は用意してあります。

- `self.regs.read(i)` と `self.regs.write(i, 値)`: レジスタファイル
- `self.bus.load(番地, バイト数)` と `self.bus.store(番地, バイト数, 値)`: メモリ
- `alu(op, a, b)`: a、bは0以上の32ビット値。負の即値は `& MASK` してから渡す

loadの `f3` は、下の2ビットがバイト数（0→1、1→2、2→4）、その上のビットが「0で埋める」印です。0ならば `sign_extend` してください。

テストでは、1から10までの和、フィボナッチ数、バブルソートなど、本物の機械語を動かします。
@@code
from alu import alu
from signed import to_signed, sign_extend
from ram import RAM, RegisterFile
from decoder import decode

MASK = 0xffffffff
ALU_OPS = ("add", "sll", "slt", "sltu", "xor", "srl", "or", "and")

def muldiv(f3, a, b):
    """M拡張（掛け算と割り算）"""
    sa, sb = to_signed(a), to_signed(b)
    if f3 == 0: return (a * b) & MASK
    if f3 == 1: return ((sa * sb) >> 32) & MASK
    if f3 == 2: return ((sa * b) >> 32) & MASK
    if f3 == 3: return (a * b) >> 32
    if f3 == 5: return a // b if b else MASK
    if f3 == 7: return a % b if b else a
    if b == 0: return MASK if f3 == 4 else a
    q = abs(sa) // abs(sb)
    if (sa < 0) != (sb < 0): q = -q
    return (q if f3 == 4 else sa - q * sb) & MASK

def taken(f3, a, b):
    """分岐するかどうか"""
    if f3 == 0: return a == b
    if f3 == 1: return a != b
<<<
    # TODO: 4 は blt、5 は bge（符号付き）、6 は bltu、7 は bgeu
    return False
===
    if f3 == 4: return to_signed(a) < to_signed(b)
    if f3 == 5: return to_signed(a) >= to_signed(b)
    if f3 == 6: return a < b
    return a >= b
>>>

class CPU:
    def __init__(self, bus, pc=0x80000000):
        self.bus = bus
        self.pc = pc
        self.regs = RegisterFile()
        self.halted = False
        self.count = 0      # 実行した命令の数
        self.decoded = {}   # 一度読み解いた命令の控え

    def step(self):
        w = self.bus.load(self.pc, 4)          # フェッチ
        d = self.decoded.get(w)
        if d is None:
            d = self.decoded[w] = decode(w)    # デコード
        self.pc = self.execute(d)              # 実行・書き戻し
        self.count += 1

    def execute(self, d):
        """命令を1つ実行し、次の PC を返す"""
        regs, op, pc = self.regs, d.op, self.pc
        a = regs.read(d.rs1)
        b = regs.read(d.rs2)
        nxt = (pc + 4) & MASK

        if op == 0x33:                         # R形式の計算
            if d.f7 == 1:
                regs.write(d.rd, muldiv(d.f3, a, b))
            else:
                name = ALU_OPS[d.f3]
<<<
                # TODO: f7 が 0x20 なら add → sub、srl → sra
===
                if d.f7 == 0x20:
                    name = "sub" if d.f3 == 0 else "sra"
>>>
                regs.write(d.rd, alu(name, a, b))
<<<
        # TODO: 0x13 (I形式の計算), 0x03 (load), 0x23 (store), 0x63 (branch)
        # TODO: 0x37 (lui), 0x17 (auipc), 0x6f (jal), 0x67 (jalr)
===
        elif op == 0x13:                       # I形式の計算
            name = ALU_OPS[d.f3]
            if d.f3 == 5 and d.f7 == 0x20:
                name = "sra"
            regs.write(d.rd, alu(name, a, d.imm & MASK))
        elif op == 0x03:                       # load
            size = 1 << (d.f3 & 3)
            v = self.bus.load((a + d.imm) & MASK, size)
            if d.f3 < 2:
                v = sign_extend(v, size * 8)
            regs.write(d.rd, v)
        elif op == 0x23:                       # store
            self.bus.store((a + d.imm) & MASK, 1 << d.f3, b)
        elif op == 0x63:                       # branch
            if taken(d.f3, a, b):
                nxt = (pc + d.imm) & MASK
        elif op == 0x37:                       # lui
            regs.write(d.rd, d.imm)
        elif op == 0x17:                       # auipc
            regs.write(d.rd, pc + d.imm)
        elif op == 0x6f:                       # jal
            regs.write(d.rd, nxt)
            nxt = (pc + d.imm) & MASK
        elif op == 0x67:                       # jalr
            regs.write(d.rd, nxt)
            nxt = (a + d.imm) & MASK & ~1
>>>
        elif op == 0x73:                       # ecall など
            nxt = self.system(d, nxt)
        elif op != 0x0f:                       # 0x0f は fence。何もしなくてよい
            raise NotImplementedError("まだ作っていない命令です: %r" % d)
        return nxt

    def system(self, d, nxt):
        """ここでは ecall でも ebreak でも止まる。OSの部で作り直す"""
        self.halted = True
        return nxt

    def run(self, limit=100000):
        while not self.halted and limit > 0:
            self.step()
            limit -= 1
        return self

def run_words(words, limit=100000, base=0x80000000):
    """機械語の並びをメモリに置いて動かす"""
    ram = RAM(65536, base)
    for i, w in enumerate(words):
        ram.store(base + 4 * i, 4, w)
    cpu = CPU(ram, base)
    cpu.regs.write(2, base + 65536)
    return cpu.run(limit)

# 1 から 10 まで足すプログラム
SUM10 = [
    0x00000513,  #       li   a0, 0
    0x00100293,  #       li   t0, 1
    0x00a00313,  #       li   t1, 10
    0x00550533,  # loop: add  a0, a0, t0
    0x00128293,  #       addi t0, t0, 1
    0xfe535ce3,  #       bge  t1, t0, loop
    0x00000073,  #       ecall
]

if __name__ == "__main__":
    cpu = run_words(SUM10)
    print("1 + 2 + ... + 10 =", cpu.regs.read(10))
    print("実行した命令の数:", cpu.count)
@@tests
from cpu import *

ECALL = 0x73

def reg(words, i, want, label, limit=100000):
    c = run_words(words, limit)
    ok(c.halted, label + ": %d 命令実行しても終わりませんでした" % limit)
    eqx(c.regs.read(i), want & 0xffffffff, label)
    return c

@test("I形式の計算")
def _():
    reg([0xfff00513, ECALL], 10, -1, "addi a0, x0, -1")
    reg([0x0f000513, 0x00f54513, ECALL], 10, 0xff, "xori")
    reg([0x80000537, 0x41f55513, ECALL], 10, 0xffffffff, "lui のあと srai で 31")
    reg([0x80000537, 0x01f55513, ECALL], 10, 1, "lui のあと srli で 31")

@test("R形式の計算（sub と sra）")
def _():
    reg([0x00500513, 0x00700593, 0x40b50633, ECALL], 12, -2, "5 - 7")
    reg([0xff000513, 0x00200593, 0x40b55633, ECALL], 12, -4, "-16 >> 2 (sra)")
    reg([0xff000513, 0x00200593, 0x00b55633, ECALL], 12, 0x3ffffffc, "-16 >> 2 (srl)")
    reg([0x00600513, 0x00700593, 0x02b50633, ECALL], 12, 42, "6 * 7")

@test("メモリの読み書き")
def _():
    base = [0x80001537, 0xf8000593, 0x00b52023]  # a0 = 0x80001000, a1 = -128, sw a1, 0(a0)
    reg(base + [0x00052603, ECALL], 12, -128, "lw")
    reg(base + [0x00050603, ECALL], 12, -128, "lb（符号拡張）")
    reg(base + [0x00054603, ECALL], 12, 0x80, "lbu")
    reg(base + [0x00051603, ECALL], 12, -128, "lh")
    reg(base + [0x00055603, ECALL], 12, 0xff80, "lhu")
    reg(base + [0x00b502a3, 0x00452603, ECALL], 12, 0x8000, "sb で 5(a0) に書いたあとの lw")

@test("6種類の分岐")
def _():
    # a0 = -1, a1 = 1, 分岐すれば a2 = 1、しなければ 0
    def br(w, want, label):
        reg([0xfff00513, 0x00100593, 0x00100613, w, 0x00000613, ECALL], 12, want, label)
    br(0x00b50463, 0, "beq -1, 1")
    br(0x00b51463, 1, "bne -1, 1")
    br(0x00b54463, 1, "blt -1, 1（符号付き）")
    br(0x00b55463, 0, "bge -1, 1（符号付き）")
    br(0x00b56463, 0, "bltu 0xffffffff, 1")
    br(0x00b57463, 1, "bgeu 0xffffffff, 1")

@test("jal, jalr, auipc")
def _():
    reg([0x008000ef, ECALL, 0x00008513, ECALL], 10, 0x80000004, "jal が ra に入れる番地")
    reg([0x00000517, 0x01050067, ECALL, ECALL, 0x00700593, ECALL], 11, 7, "auipc と jalr で飛ぶ")
    reg([0x00001517, ECALL], 10, 0x80001000, "auipc a0, 1")

@test("1から10までの和")
def _():
    c = reg(SUM10, 10, 55, "合計")
    eq(c.count, 34, "実行した命令の数")

@test("再帰でフィボナッチ数 fib(12) = 144")
def _():
    reg([0x00c00513, 0x008000ef, 0x00000073, 0x00200293, 0x04554063, 
         0xff010113, 0x00112623, 0x00812423, 0x00912223, 0x00050413, 0xfff40513, 0xfe1ff0ef, 0x00050493, 0xffe40513, 0xfd5ff0ef, 0x00950533, 0x00412483, 0x00812403, 0x00c12083, 0x01010113, 0x00008067], 10, 144, "fib(12)")

@test("バブルソート")
def _():
    prog = [0x80001537, 0x00600593]
    data = [31, 4, 15, 9, 26, 5]
    for i, v in enumerate(data):
        prog += [v << 20 | 0x293, (i * 4 & 31) << 7 | 0x00552023]   # li t0, v ; sw t0, i*4(a0)
    prog += [0xfff58593, 0x02b05863, 0x00050293, 0x00058313, 0x0002a383, 0x0042ae03, 0x007e5663, 
             0x01c2a023, 0x0072a223, 0x00428293, 0xfff30313, 0xfe6042e3, 0xfd1ff06f, 0x00000073]
    c = run_words(prog)
    ok(c.halted, "ソートが終わりませんでした")
    eq([c.bus.load(0x80001000 + 4 * i, 4) for i in range(6)], sorted(data), "並べ替えた結果")
@@hint
I形式の計算では、即値を `d.imm & MASK` に直して `alu` に渡します。`sra` になるのは、`d.f3 == 5 and d.f7 == 0x20` のときだけです。
@@hint
loadのバイト数は `1 << (d.f3 & 3)`、番地は `(a + d.imm) & MASK` です。符号拡張が必要なのは `f3` が0（lb）と1（lh）のときです。lwはもともと32ビットなので不要です。
@@hint
`jalr` では、rdに書く前に飛び先を計算してください。rdとrs1が同じレジスタのことがあります。このコードでは、最初に `a` へ読んであるので安全です。
@@quiz
CPUは、メモリから読んだ4バイトが「命令」なのか「データ」なのかを、どうやって見分けているでしょうか？
- [ ] 命令にだけ付いている印のビットを見る
- [ ] 命令は専用のメモリに置かれている
- [x] 見分けていない。PCが指した番地にあるものを命令として読むだけ
> 命令もデータも同じメモリに置く方式を、プログラム内蔵方式（ノイマン型）と呼びます。だからこそ、コンパイラがデータとして作った機械語を、そのまま実行できます。
