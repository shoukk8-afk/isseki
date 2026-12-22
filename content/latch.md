@@goal 出力を入力に戻す回路で、1ビットを覚えます。クロックに合わせて書き込むレジスタになります。
@@body
ここまでの回路は、入力が決まれば出力が決まりました。過去のことは何も覚えていません。こういう回路を組み合わせ回路と呼びます。CPUには、計算の途中の値を**覚えておく**場所が必要です。

## 出力を入力に戻すと、記憶になる

NAND2個を、互いの出力を相手の入力につないでみます。これがSRラッチです。

{{w:latch}}

SとRが両方1のとき、2個のNANDはどちらも「相手の反対」を出します。Qが1なら、もう一方は0。もう一方が0だから、Qは1。**自分たちで支え合って、値を保ち続けます。** Sを一瞬0にするとQは1になり、Rを一瞬0にするとQは0になります。そのあと両方1に戻しても、最後の状態が残ります。

電源を切ると支え合いが崩れて、値は消えます。メモリが「揮発性」なのはこのためです。

## Dラッチ：書き込み信号をつける

SとRを直接扱うのは不便なので、データ `d` と書き込み許可 `en` で動くようにします。

```
S = nand(d, en)
R = nand(NOT d, en)
```

`en` が1の間は、dがそのままQに通り抜けます（透過）。`en` を0にした瞬間の値が、そのあと保たれます。

## Dフリップフロップ：一瞬だけ書き込む

透過したままでは困ることがあります。「レジスタの値に1を足して、同じレジスタに戻す」という回路を考えてください。enが1の間、足した結果がすぐ入力に回って、また1足され、止まらなくなります。

そこで、Dラッチを2個つなぎ、逆のタイミングで開け閉めします。

- クロックが0の間: 前段（マスター）が入力を取り込む。後段（スレーブ）は閉じている
- クロックが1の間: 前段は閉じる。後段が開いて、取り込んだ値を出力する

すると、出力が変わるのは**クロックが0から1に上がる瞬間だけ**になります。空港の二重扉のように、2枚が同時に開くことはありません。これがDフリップフロップです。

{{w:dff}}

## クロックが全体の足並みをそろえる

計算回路は、信号が落ち着くまでに時間がかかり、途中ではでたらめな値が出ます。フリップフロップは、落ち着いたころに来るクロックの瞬間だけを写し取ります。コンピュータの動きは、「組み合わせ回路で計算し、次のクロックで写し取る」の繰り返しです。3GHzのCPUは、これを1秒に30億回行っています。
@@deep DRAMは「漏れるバケツ」
フリップフロップは1ビットに20石前後を使います。CPUの中のキャッシュに使うSRAMは、1ビットを6石で作るのが基本です。メインメモリに使うDRAMは、トランジスタ1石とコンデンサ1個で1ビットです。電荷が少しずつ漏れて消えてしまうので、数十ミリ秒ごとに全部を読んで書き直す「リフレッシュ」が欠かせません。Dynamicの名前はここから来ています。小さく作れるので、大容量で安くなります。
@@task
`latch.py` を完成させてください。フィードバックのある回路は、値が変わらなくなるまで繰り返し計算すると、シミュレートできます。

1. `SRLatch.update(s, r)`: 2個のNANDを、落ち着くまで計算してQを返す
2. `DLatch.update(d, en)`: SRラッチに、NANDで作ったSとRを渡す
3. `DFF.update(d, clk)`: マスターとスレーブの2段。戻り値はQ
4. `Register.update(bits, write, clk)`: DFFを `width` 個並べる。`write` が0のときは、いまの値を書き直して保つ（MUXを使う）
@@code
from nand import nand
from gates import NOT, AND, OR, XOR, MUX

class SRLatch:
    """s, r は普段 1。0 にした側が効く"""
    def __init__(self):
        self.q, self.nq = 0, 1

    def update(self, s, r):
        for _ in range(4):  # 値が落ち着くまで回す
<<<
            pass  # TODO: self.q = nand(s, もう片方) / self.nq = nand(r, ...)
===
            self.q = nand(s, self.nq)
            self.nq = nand(r, self.q)
>>>
        return self.q

class DLatch:
    """en が 1 の間は d が通り抜け、0 になると保つ"""
    def __init__(self):
        self.sr = SRLatch()

    def update(self, d, en):
<<<
        return 0  # TODO
===
        return self.sr.update(nand(d, en), nand(NOT(d), en))
>>>

class DFF:
    """clk が 0 から 1 に上がった瞬間の d を覚える"""
    def __init__(self):
        self.master = DLatch()
        self.slave = DLatch()

    def update(self, d, clk):
<<<
        return 0  # TODO: master は clk=0 のとき開き、slave は clk=1 のとき開く
===
        m = self.master.update(d, NOT(clk))
        return self.slave.update(m, clk)
>>>

class Register:
    def __init__(self, width=32):
        self.dffs = [DFF() for _ in range(width)]
        self.bits = [0] * width

    def update(self, bits, write, clk):
        """write=1 なら bits を、0 ならいまの値を、クロックの立ち上がりで取り込む"""
<<<
        return self.bits  # TODO
===
        self.bits = [f.update(MUX(write, old, new), clk) for f, old, new in zip(self.dffs, self.bits, bits)]
        return self.bits
>>>

def pulse(reg, bits, write=1):
    """クロックを1回打つ（0 → 1）"""
    reg.update(bits, write, 0)
    return reg.update(bits, write, 1)

if __name__ == "__main__":
    from adder import to_bits, to_int, add_bits
    # レジスタの値に1を足して戻す。クロックのたびに数が進む
    counter = Register(8)
    one = to_bits(1, 8)
    for i in range(6):
        nxt, c = add_bits(counter.bits, one)
        pulse(counter, nxt)
        print("クロック%d回目: %d" % (i + 1, to_int(counter.bits)))
@@tests
from latch import *
from adder import to_bits, to_int, add_bits

@test("SRラッチがセット・リセット・保持する")
def _():
    l = SRLatch()
    eq(l.update(0, 1), 1, "S=0 のときの Q")
    eq(l.update(1, 1), 1, "S を1に戻したあとの Q（保持）")
    eq(l.update(1, 0), 0, "R=0 のときの Q")
    eq(l.update(1, 1), 0, "R を1に戻したあとの Q（保持）")

@test("Dラッチが透過し、保持する")
def _():
    l = DLatch()
    eq(l.update(1, 1), 1, "en=1, d=1")
    eq(l.update(0, 1), 0, "en=1, d=0")
    eq(l.update(1, 1), 1, "en=1, d=1")
    eq(l.update(1, 0), 1, "en=0 にした直後")
    eq(l.update(0, 0), 1, "en=0 で d が変わっても")

@test("DFFは立ち上がりでだけ変わる")
def _():
    f = DFF()
    f.update(0, 0); f.update(0, 1)
    eq(f.update(1, 1), 0, "clk=1 のまま d を1にしたとき")
    eq(f.update(1, 0), 0, "clk を0に下げたとき")
    eq(f.update(1, 1), 1, "clk を1に上げたとき")
    eq(f.update(0, 1), 1, "そのあと d が変わったとき")

@test("レジスタの書き込みと保持")
def _():
    r = Register(8)
    eq(to_int(pulse(r, to_bits(0xa5, 8))), 0xa5, "0xa5 を書いたあと", True)
    eq(to_int(pulse(r, to_bits(0xff, 8), 0)), 0xa5, "write=0 で 0xff を渡したあと", True)
    eq(to_int(pulse(r, to_bits(0x3c, 8))), 0x3c, "0x3c を書いたあと", True)

@test("値を自分に戻すカウンタが暴走しない")
def _():
    r = Register(8)
    for i in range(1, 21):
        n, c = add_bits(r.bits, to_bits(1, 8))
        pulse(r, n)
        eq(to_int(r.bits), i, "%d回目のクロックのあと" % i)
@@hint
SRラッチの本体は、`self.q = nand(s, self.nq)` と `self.nq = nand(r, self.q)` の2行です。互いに相手の出力を使います。
@@hint
DFFでは、マスターの `en` に `NOT(clk)`、スレーブの `en` に `clk` を渡します。スレーブのデータ入力は、マスターの出力です。
@@hint
Registerは、各ビットに `MUX(write, いまの値, 新しい値)` を通してからDFFに入れます。
@@quiz
クロックの周期を、いちばん長い計算回路の遅れより短くすると、何が起きますか？
- [ ] 計算が速く終わるだけで、結果は変わらない
- [x] 計算が落ち着く前の値を写し取り、結果が狂う
- [ ] フリップフロップが、計算が終わるまで待つ
> クロックは計算の終わりを知りません。間に合わない回路が1か所でもあると、そこで値が壊れます。オーバークロックに限界があるのはこのためです。
