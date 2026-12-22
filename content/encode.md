@@goal 命令の項目を、決められた位置に詰めて32ビットの機械語にします。デコーダの逆です。
@@body
CPUができました。でも、動かすプログラムは16進数で手書きしています。ここからは、**人が書いた文字を機械語に変える道具**を自分で作ります。まずアセンブラ、次にCコンパイラです。

## コンピュータの上で、コンピュータの道具を作る

最初のアセンブラは、機械語で書くしかありませんでした。それができれば、アセンブリでもっとよい道具が書けます。その道具で、さらに高級な言語のコンパイラを書く。このように、道具で次の道具を作って引き上げていくことを、**ブートストラップ**と呼びます。自分の靴ひもをつかんで自分を持ち上げる、という言い回しが語源で、「コンピュータをブートする」の語源でもあります。

ここではPythonを足がかりに使います。

## 詰める

デコーダでは `(w >> lo) & 幅` で取り出しました。詰めるときは逆に、`(値 & 幅) << lo` をORで重ねます。

```python
word = f7 << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op
```

即値は、書式ごとの場所にばらして入れます。

{{w:formats}}

## 黙って間違えない

詰める前に、値がその幅に入るかを必ず調べます。12ビットの場所に5000を入れようとしたとき、上の桁を黙って捨てると、**エラーも出ずに違う値で動くプログラム**ができてしまいます。道具作りで一番大事なのは、できないことをはっきり断ることです。

| 書式 | 範囲 | 条件 |
|---|---|---|
| I、S | −2048〜2047 | |
| B | −4096〜4094 | 偶数 |
| J | −1048576〜1048574 | 偶数 |
| U | 下の12ビットは0として捨てる | |

## 往復させて確かめる

`encode` した結果を、前に作った `decode` に通せば、元の値に戻るはずです。このように、逆の操作を2つ用意して往復させる検査は、間違いを見つける力が強く、書くのも簡単です。圧縮と展開、暗号化と復号、保存と読み込みにも、同じ考え方が使えます。
@@deep 信頼を信頼することについて
UNIXを作ったケン・トンプソンは、1984年の講演で不気味な実験を紹介しました。コンパイラに「ログイン用のプログラムをコンパイルするときは裏口を仕込む」「コンパイラ自身をコンパイルするときは、この細工を仕込む」という改造をします。一度それで作れば、ソースコードから細工を消しても、出来上がるコンパイラには裏口が残り続けます。

道具は道具で作られているので、ソースコードを読むだけでは、完全に安全だとは言い切れません。いまは、別系統のコンパイラで作って結果を突き合わせる方法や、小さなアセンブラから全部を積み上げ直す取り組みが進んでいます。
@@task
`encode.py` を完成させてください。

- `fit(value, bits, step)`: 符号付き `bits` ビットに入り、`step` の倍数であることを確かめて返す。だめなら `EncodeError`
- `r_type` `i_type` `s_type` `b_type` `u_type` `j_type`: 32ビットの機械語（0以上の整数）を返す

負の数も、`(value >> 5) & 127` のようにずらしてからマスクすれば、2の補数のビットがそのまま取り出せます。
@@code
class EncodeError(Exception):
    pass

def fit(value, bits, step=1):
    """符号付き bits ビットに入るかを確かめる"""
<<<
    return value  # TODO: 範囲外と、step の倍数でないときは EncodeError
===
    low, high = -(1 << (bits - 1)), (1 << (bits - 1)) - 1
    if value < low or value > high:
        raise EncodeError("%d は %d ビットに入りません（%d〜%d）" % (value, bits, low, high))
    if value % step:
        raise EncodeError("%d は %d の倍数ではありません" % (value, step))
    return value
>>>

def r_type(f7, rs2, rs1, f3, rd, op=0x33):
    return f7 << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op

def i_type(imm, rs1, f3, rd, op=0x13):
<<<
    return 0  # TODO
===
    fit(imm, 12)
    return (imm & 0xfff) << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op
>>>

def s_type(imm, rs2, rs1, f3, op=0x23):
<<<
    return 0  # TODO
===
    fit(imm, 12)
    return ((imm >> 5) & 127) << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | (imm & 31) << 7 | op
>>>

def b_type(offset, rs2, rs1, f3, op=0x63):
<<<
    return 0  # TODO: 12 → 31、10〜5 → 30〜25、4〜1 → 11〜8、11 → 7
===
    fit(offset, 13, 2)
    return (((offset >> 12) & 1) << 31 | ((offset >> 5) & 63) << 25 | rs2 << 20 | rs1 << 15 |
            f3 << 12 | ((offset >> 1) & 15) << 8 | ((offset >> 11) & 1) << 7 | op)
>>>

def u_type(value, rd, op):
    """value の上位20ビットを使う"""
<<<
    return 0  # TODO
===
    return (value & 0xfffff000) | rd << 7 | op
>>>

def j_type(offset, rd, op=0x6f):
<<<
    return 0  # TODO: 20 → 31、10〜1 → 30〜21、11 → 20、19〜12 → 19〜12
===
    fit(offset, 21, 2)
    return (((offset >> 20) & 1) << 31 | ((offset >> 1) & 1023) << 21 | ((offset >> 11) & 1) << 20 |
            ((offset >> 12) & 255) << 12 | rd << 7 | op)
>>>

if __name__ == "__main__":
    print("addi a0, a0, -1   -> %08x" % i_type(-1, 10, 0, 10))
    print("sw   t0, -4(s0)   -> %08x" % s_type(-4, 5, 8, 2))
    print("bne  a0, a1, -4   -> %08x" % b_type(-4, 11, 10, 1))
    print("jal  ra, +2048    -> %08x" % j_type(2048, 1))
@@tests
from encode import *
from decoder import decode

@test("範囲の検査")
def _():
    eq(fit(2047, 12), 2047, "fit(2047, 12)")
    eq(fit(-2048, 12), -2048, "fit(-2048, 12)")
    raises(EncodeError, lambda: fit(2048, 12), "fit(2048, 12)")
    raises(EncodeError, lambda: fit(-2049, 12), "fit(-2049, 12)")
    raises(EncodeError, lambda: fit(3, 13, 2), "fit(3, 13, 2)")

@test("本物の機械語と一致する")
def _():
    eqx(i_type(-1, 10, 0, 10), 0xfff50513, "addi a0, a0, -1")
    eqx(i_type(8, 2, 2, 5, 0x03), 0x00812283, "lw t0, 8(sp)")
    eqx(s_type(-4, 5, 8, 2), 0xfe542e23, "sw t0, -4(s0)")
    eqx(b_type(-4, 11, 10, 1), 0xfeb51ee3, "bne a0, a1, -4")
    eqx(u_type(0x12345000, 10, 0x37), 0x12345537, "lui a0, 0x12345")
    eqx(j_type(8, 1), 0x008000ef, "jal ra, +8")
    eqx(j_type(2048, 1), 0x001000ef, "jal ra, +2048")

@test("decode と往復して元に戻る")
def _():
    for imm in (-2048, -1, 0, 1, 5, 1365, 2047):
        eq(decode(i_type(imm, 3, 4, 5)).imm, imm, "I形式の即値")
        d = decode(s_type(imm, 6, 7, 2))
        eq((d.imm, d.rs2, d.rs1, d.f3), (imm, 6, 7, 2), "S形式の (imm, rs2, rs1, f3)")
    for off in (-4096, -2, 0, 2, 30, 32, 1024, 2046, 2048, 4094):
        eq(decode(b_type(off, 1, 2, 5)).imm, off, "B形式の距離")
    for off in (-1048576, -2, 0, 2, 2046, 2048, 4096, 699050, 1048574):
        eq(decode(j_type(off, 1)).imm, off, "J形式の距離")

@test("入らない即値を断る")
def _():
    raises(EncodeError, lambda: i_type(5000, 1, 0, 1), "i_type(5000, ...)")
    raises(EncodeError, lambda: s_type(-3000, 1, 1, 2), "s_type(-3000, ...)")
    raises(EncodeError, lambda: b_type(4096, 1, 1, 0), "b_type(4096, ...)")
    raises(EncodeError, lambda: b_type(5, 1, 1, 0), "b_type(5, ...)")
    raises(EncodeError, lambda: j_type(1048576, 1), "j_type(1048576, ...)")
@@hint
S形式は、即値の上7ビット `(imm >> 5) & 127` を25桁目から、下5ビット `imm & 31` を7桁目から置きます。
@@hint
B形式は4つに分かれます。`((offset >> 12) & 1) << 31`、`((offset >> 5) & 63) << 25`、`((offset >> 1) & 15) << 8`、`((offset >> 11) & 1) << 7` を、rs2、rs1、f3、opと一緒にORでつなぎます。
@@quiz
アセンブラが、入らない即値を黙って切り詰めたとします。`addi a0, zero, 5000` は、実際にはa0に何を入れるでしょうか？
- [ ] 5000
- [ ] 0
- [x] 904
> 5000 − 4096 = 904。下の12ビットだけが残り、最上位ビットが0なので正の数です。エラーも出ないので、原因を探すのに何時間もかかります。
