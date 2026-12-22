@@goal 引き算を、足し算の回路だけで済ませます。そのために負の数の表し方を決めます。
@@body
引き算の回路を別に作る必要はありません。`a - b` を `a + (-b)` と考え、**負の数をうまく表す**だけで、加算器がそのまま引き算器になります。

## 時計の針で考える

12時間の時計で「3時間戻す」のと「9時間進める」のは、同じ結果になります。12でひと回りする世界では、−3と+9は同じものです。

32ビットの加算器は、2の32乗でひと回りする時計です。だから −b の代わりに `2**32 - b` を足せば、同じ答えになります。この表し方が**2の補数**です。

| 8ビットの並び | 符号なしで読むと | 2の補数で読むと |
|---|---|---|
| 00000000 | 0 | 0 |
| 00000001 | 1 | 1 |
| 01111111 | 127 | 127 |
| 10000000 | 128 | −128 |
| 11111111 | 255 | −1 |

最上位ビットが1なら負です。このビットは、「−128の重みを持つ桁」と考えることもできます。

{{w:twos}}

**ビットの並び自体には、正も負もありません。** 同じ `11111111` を、255と読むか−1と読むかは、使う側が決めます。加算の回路はどちらでもまったく同じです。違いが出るのは、比べるときや、桁数を増やすとき、右にずらすときです。

## 反転して1を足す

`2**32 - b` は引き算に見えますが、こう変形できます。

```
2**32 - b  =  (2**32 - 1 - b) + 1  =  (bの全ビットを反転したもの) + 1
```

`2**32 - 1` は全ビットが1の数なので、そこから引くのは各桁の反転と同じです。反転はNOT、+1は**加算器の最初の桁上がり入力に1を入れる**だけで済みます。つまり、XORを32個足すだけで、足し算と引き算を1つの回路で切り替えられます。

```
b' = b XOR sub      （sub=1 なら反転、0 ならそのまま）
答え = a + b' + sub
```

## あふれを見つける

符号付きの足し算では、桁上がりの有無だけでは、あふれを判定できません。**正+正が負になった、または負+負が正になった**とき、つまり「aとb'の符号が同じで、答えの符号だけが違う」ときが、符号付きオーバーフローです。

この判定は大小比較に使います。`a < b` は `a - b` が負かどうかでわかりますが、途中であふれると符号が逆になります。そこで「符号 XOR オーバーフロー」を見ます。
@@deep 1996年のアリアン5
欧州のロケット、アリアン5の初号機は、打ち上げから40秒足らずで壊れました。慣性誘導装置のソフトウェアが、64ビットの浮動小数点数を16ビットの符号付き整数に変換したとき、値が32767を超えてあふれたことが引き金でした。先代のアリアン4では超えなかった値が、加速の大きいアリアン5では超えたのです。ビット幅は、仕様の一部です。
@@task
`signed.py` を完成させてください。

- `to_signed(n, width)`: 符号なしの整数を、2の補数として読み直す（例: `to_signed(255, 8)` は −1）
- `sign_extend(n, width)`: `width` ビットの数を、値を変えずに32ビットに広げる。戻り値は符号なし（例: `sign_extend(0x80, 8)` は `0xFFFFFF80`）
- `add_sub(xs, ys, sub)`: ビット列の足し算と引き算。`(結果のビット列, 桁上がり, オーバーフロー)` を返す
- `less_than(xs, ys)`: 符号付きで xs < ys なら1
@@code
from gates import NOT, AND, OR, XOR, MUX
from adder import to_bits, to_int, add_bits

def to_signed(n, width=32):
<<<
    return n  # TODO: 最上位ビットが1なら 2**width を引く
===
    return n - (1 << width) if (n >> (width - 1)) & 1 else n
>>>

def sign_extend(n, width):
    """width ビットの数を32ビットに広げる（戻り値は 0 以上）"""
<<<
    return n  # TODO
===
    return to_signed(n, width) & 0xffffffff
>>>

def add_sub(xs, ys, sub):
    """sub=0 なら足し算、1 なら引き算。(結果, 桁上がり, オーバーフロー)"""
<<<
    zs = ys        # TODO: sub が 1 なら各ビットを反転
    out, carry = add_bits(xs, zs, 0)  # TODO: 最初の桁上がり
    overflow = 0   # TODO: xs と zs の符号が同じで、答えの符号だけが違う
===
    zs = [XOR(y, sub) for y in ys]
    out, carry = add_bits(xs, zs, sub)
    same = NOT(XOR(xs[-1], zs[-1]))
    overflow = AND(same, XOR(xs[-1], out[-1]))
>>>
    return out, carry, overflow

def less_than(xs, ys):
    """符号付きで xs < ys なら 1"""
<<<
    return 0  # TODO: 引き算して、符号 XOR オーバーフロー
===
    out, carry, overflow = add_sub(xs, ys, 1)
    return XOR(out[-1], overflow)
>>>

if __name__ == "__main__":
    for a, b in ((10, 3), (3, 10), (-5, 7), (-100, 100)):
        xs, ys = to_bits(a & 255, 8), to_bits(b & 255, 8)
        out, carry, over = add_sub(xs, ys, 1)
        note = "  ← 8ビットではあふれた" if over else ""
        print("%d - %d = %d%s" % (a, b, to_signed(to_int(out), 8), note))
    print("-100 < 100 :", less_than(to_bits(-100 & 255, 8), to_bits(100, 8)))
@@tests
from signed import *
import random

@test("2の補数として読む")
def _():
    for n, w, y in ((255, 8, -1), (128, 8, -128), (127, 8, 127), (0, 8, 0), (0xffffffff, 32, -1), (0x7ff, 12, 2047), (0x800, 12, -2048)):
        eq(to_signed(n, w), y, "to_signed(%d, %d)" % (n, w))

@test("符号拡張")
def _():
    eqx(sign_extend(0x80, 8), 0xffffff80, "sign_extend(0x80, 8)")
    eqx(sign_extend(0x7f, 8), 0x7f, "sign_extend(0x7f, 8)")
    eqx(sign_extend(0xfff, 12), 0xffffffff, "sign_extend(0xfff, 12)")

@test("引き算")
def _():
    for _ in range(60):
        a, b = random.getrandbits(32), random.getrandbits(32)
        out, c, v = add_sub(to_bits(a, 32), to_bits(b, 32), 1)
        eqx(to_int(out), (a - b) & 0xffffffff, "0x%x - 0x%x" % (a, b))

@test("足し算も壊れていない")
def _():
    out, c, v = add_sub(to_bits(200, 8), to_bits(100, 8), 0)
    eq((to_int(out), c), (44, 1), "8ビットの 200 + 100（結果, 桁上がり）")

@test("オーバーフローの検出（8ビット全部の境目）")
def _():
    for a in (-128, -127, -1, 0, 1, 126, 127):
        for b in (-128, -127, -1, 0, 1, 126, 127):
            for sub in (0, 1):
                r = a - b if sub else a + b
                out, c, v = add_sub(to_bits(a & 255, 8), to_bits(b & 255, 8), sub)
                eq(v, 0 if -128 <= r <= 127 else 1, "%d %s %d のオーバーフロー" % (a, "-+"[1 - sub], b))

@test("符号付きの比較")
def _():
    for a in (-128, -100, -1, 0, 1, 100, 127):
        for b in (-128, -100, -1, 0, 1, 100, 127):
            eq(less_than(to_bits(a & 255, 8), to_bits(b & 255, 8)), 1 if a < b else 0, "less_than(%d, %d)" % (a, b))
@@hint
`sign_extend` は、いったん `to_signed` で負の数に直し、`& 0xffffffff` で32ビットの並びに戻すと1行で書けます。
@@hint
各ビットの反転は `[XOR(y, sub) for y in ys]`。+1は `add_bits(xs, zs, sub)` の3つめの引数です。
@@hint
オーバーフローは、`xs[-1]`（xの符号）と `zs[-1]` が同じで、`out[-1]` がそれと違うときです。XORは「違うなら1」なので、`AND(NOT(XOR(xs[-1], zs[-1])), XOR(xs[-1], out[-1]))` になります。
@@quiz
RISC-Vの `lb`（1バイト読む）と `lbu` の違いは何でしょうか？ メモリの値は 0xFF だとします。
- [ ] lbは速く、lbuは遅い
- [x] lbはレジスタに−1を、lbuは255を入れる
- [ ] lbは上位から、lbuは下位から読む
> 8ビットを32ビットに広げるとき、`lb` は符号拡張し、`lbu`（unsigned）は上を0で埋めます。ビットの読み方は、このように命令のほうに書かれています。
