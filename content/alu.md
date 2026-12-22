@@goal 足す・引く・比べる・ずらす・ビット演算をまとめた、CPUの計算担当を作ります。
@@body
ALU（算術論理演算装置）は、2つの数と「何をするか」の番号を受け取り、答えを1つ返す回路です。CPUの中で実際に計算をしているのは、ここです。

## 全部計算して、1つを選ぶ

MUXのレッスンで見たとおり、回路では全部の計算を同時に行い、最後に必要なものを選びます。

{{w:alu}}

このコースのALUは、RISC-Vという実在する命令セットの基本命令に合わせて、10種類の演算を持ちます。

| 名前 | 計算 | 使いみち |
|---|---|---|
| add / sub | a + b / a − b | 計算全般、番地の計算 |
| and / or / xor | ビットごとの論理演算 | 一部のビットを取り出す、立てる、反転する |
| slt | 符号付きで a < b なら1 | 大小比較 |
| sltu | 符号なしで a < b なら1 | 番地どうしの比較など |
| sll | 左へずらす | 2倍、4倍、8倍 |
| srl | 右へずらし、上は0で埋める | 符号なしの割り算（÷2のn乗） |
| sra | 右へずらし、上は符号で埋める | 符号付きの割り算（切り捨ての向きは −∞ 側） |

ずらす量は、bの**下位5ビット**（0〜31）だけを使います。

## 仕様と回路を分けて考える

ここから、同じALUを2通りに書きます。

1. `alu(op, a, b)`: Pythonの整数演算で書いた、速い版。**何をすべきか**を表す仕様書でもある
2. `alu_gates(op, a, b)`: ゲートだけで組んだ版。**どう作るか**を表す

そして、大量のランダムな入力で2つを比べます。これは本物のチップ設計で行われている検証と同じ考え方です。設計チームは、ソフトウェアで書いた基準モデル（リファレンスモデル）と回路のシミュレーションを並べて走らせ、1ビットでも違えば止めます。工場に出したあとでは直せないからです。

このあと作るCPUは、速い版を使います。ゲート版と同じ答えになることを、ここで確かめておくからこそ安心して使えます。

## シフトの回路

32ビットを0〜31の好きな量だけずらす回路は、5段のMUXで作れます。1段目は「1ずらすか、そのままか」、2段目は「2ずらすか」、続いて4、8、16。ずらす量を2進数で書いた各桁が、そのまま各段の選択信号になります。これがバレルシフタです。たとえば13は `01101` なので、1と4と8の段だけがずらします。
@@deep Pentiumの割り算バグ
1994年、IntelのPentiumプロセッサで、特定の数の割り算の答えがわずかに違うことが見つかりました。割り算回路の中の表に、入れるべき値が一部抜けていたのが原因です。Intelは交換に応じ、約4億7500万ドルの費用を計上しました。この事件のあと、演算回路の正しさを数学的に証明する「形式検証」が、業界で本格的に使われるようになりました。
@@task
`alu.py` を完成させてください。a、b、戻り値はすべて 0 以上 `0xFFFFFFFF` 以下の整数です。

1. `alu(op, a, b)`: Pythonの演算子で書く。Pythonの整数は桁あふれしないので、最後に `& MASK` で32ビットに切り詰めます
2. `alu_gates(op, a, b)`: `add` `sub` `and` `or` `xor` `slt` `sltu` をゲートで計算する
3. `shift_left_gates(bits, amount_bits)`: 5段のMUXで左シフトを作る

`sltu` のヒント: a − b を加算器で計算したとき、桁上がりが**出なければ** a < b です（引ききれなかったということ）。
@@code
from gates import NOT, AND, OR, XOR, MUX
from adder import to_bits, to_int
from signed import to_signed, add_sub, less_than

MASK = 0xffffffff

def alu(op, a, b):
    """速い版（仕様）"""
    if op == "add":
        return (a + b) & MASK
<<<
    # TODO: sub and or xor slt sltu sll srl sra
===
    if op == "sub":
        return (a - b) & MASK
    if op == "and":
        return a & b
    if op == "or":
        return a | b
    if op == "xor":
        return a ^ b
    if op == "slt":
        return 1 if to_signed(a) < to_signed(b) else 0
    if op == "sltu":
        return 1 if a < b else 0
    if op == "sll":
        return (a << (b & 31)) & MASK
    if op == "srl":
        return a >> (b & 31)
    if op == "sra":
        return (to_signed(a) >> (b & 31)) & MASK
>>>
    raise ValueError("知らない演算です: %s" % op)

def alu_gates(op, a, b):
    """ゲート版（回路）"""
    xs, ys = to_bits(a, 32), to_bits(b, 32)
<<<
    # TODO: add/sub は add_sub、slt は less_than、and/or/xor は1ビットずつ
    out = [0] * 32
===
    if op in ("add", "sub"):
        out, carry, over = add_sub(xs, ys, 1 if op == "sub" else 0)
    elif op == "and":
        out = [AND(x, y) for x, y in zip(xs, ys)]
    elif op == "or":
        out = [OR(x, y) for x, y in zip(xs, ys)]
    elif op == "xor":
        out = [XOR(x, y) for x, y in zip(xs, ys)]
    elif op == "slt":
        out = [less_than(xs, ys)] + [0] * 31
    elif op == "sltu":
        diff, carry, over = add_sub(xs, ys, 1)
        out = [NOT(carry)] + [0] * 31
    else:
        raise ValueError("ゲート版にはない演算です: %s" % op)
>>>
    return to_int(out)

def shift_left_gates(bits, amount):
    """amount は5ビットの列（下の桁から）。amount[k] が 1 なら 2**k だけずらす"""
    for k in range(5):
        step = 1 << k
<<<
        # TODO: 各ビットを MUX で「そのまま」か「step だけ下の桁の値」かに
        pass
===
        bits = [MUX(amount[k], bits[i], bits[i - step] if i >= step else 0) for i in range(len(bits))]
>>>
    return bits

if __name__ == "__main__":
    a, b = 0xfffffff0, 4
    for op in ("add", "sub", "and", "or", "xor", "slt", "sltu", "sll", "srl", "sra"):
        print("%-5s %08x, %08x -> %08x" % (op, a, b, alu(op, a, b)))
@@tests
from alu import *
import random

A, B = 0x80000001, 0x7ffffff3
random.seed(7)
SAMPLES = [(0, 0), (0xffffffff, 1), (1, 0xffffffff), (A, B), (B, A), (0x80000000, 0x80000000), (5, 37)]
SAMPLES += [(random.getrandbits(32), random.getrandbits(32)) for _ in range(40)]

@test("加算と減算")
def _():
    for a, b in SAMPLES:
        eqx(alu("add", a, b), (a + b) % 2**32, "add(0x%x, 0x%x)" % (a, b))
        eqx(alu("sub", a, b), (a - b) % 2**32, "sub(0x%x, 0x%x)" % (a, b))

@test("ビット演算")
def _():
    for a, b in SAMPLES:
        eqx(alu("and", a, b), a & b, "and(0x%x, 0x%x)" % (a, b))
        eqx(alu("or", a, b), a | b, "or(0x%x, 0x%x)" % (a, b))
        eqx(alu("xor", a, b), a ^ b, "xor(0x%x, 0x%x)" % (a, b))

@test("符号付きと符号なしの比較")
def _():
    eq(alu("slt", 0xffffffff, 1), 1, "slt(-1, 1)")
    eq(alu("sltu", 0xffffffff, 1), 0, "sltu(0xffffffff, 1)")
    eq(alu("slt", 0x80000000, 0x7fffffff), 1, "slt(最小, 最大)")
    eq(alu("slt", 3, 3), 0, "slt(3, 3)")

@test("シフト")
def _():
    eqx(alu("sll", 1, 31), 0x80000000, "sll(1, 31)")
    eqx(alu("sll", 0xffffffff, 4), 0xfffffff0, "sll(0xffffffff, 4)")
    eqx(alu("srl", 0x80000000, 31), 1, "srl(0x80000000, 31)")
    eqx(alu("sra", 0x80000000, 31), 0xffffffff, "sra(0x80000000, 31)")
    eqx(alu("sra", 0x40000000, 30), 1, "sra(0x40000000, 30)")
    eqx(alu("sll", 1, 33), 2, "sll(1, 33)（下位5ビットだけ使う）")

@test("回路と仕様が一致する（ランダム検証）")
def _():
    for op in ("add", "sub", "and", "or", "xor", "slt", "sltu"):
        for a, b in SAMPLES[:24]:
            eqx(alu_gates(op, a, b), alu(op, a, b), "%s(0x%x, 0x%x) のゲート版" % (op, a, b))

@test("5段のMUXで左シフト")
def _():
    for a, b in SAMPLES[:16]:
        n = b & 31
        eqx(to_int(shift_left_gates(to_bits(a, 32), to_bits(n, 5))), (a << n) & MASK, "0x%x を左に %d" % (a, n))
@@hint
Pythonの `>>` は、負の数に使うと符号で埋めながらずらします。`sra` は `(to_signed(a) >> (b & 31)) & MASK` で済みます。
@@hint
ゲート版の `sltu` は、`diff, carry, over = add_sub(xs, ys, 1)` のあと、答えの最下位ビットを `NOT(carry)`、残りの31ビットを0にします。
@@hint
シフトの1段は、`bits = [MUX(amount[k], bits[i], bits[i-step] if i >= step else 0) for i in range(len(bits))]` です。空いた下の桁には0が入ります。
@@quiz
符号付きの −7 を `sra` で1だけ右にずらすと、いくつになりますか？
- [ ] −3
- [x] −4
- [ ] 2147483644
> 右シフトは小さいほう（−∞側）へ切り捨てるので −4 です。C言語の `-7 / 2` は0の側へ切り捨てて −3 になります。コンパイラが割り算をシフトに置き換えるときは、この差を補正しています。
