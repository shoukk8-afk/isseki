@@goal 0と1の列を数として読み、32ビットの足し算をする回路を作ります。
@@body
回路が扱うのは0と1だけです。それを**数として読む約束**を決めれば、ゲートで計算ができます。

## 2進数

10進数の桁は、右から1、10、100と10倍ずつ重くなります。2進数は、1、2、4、8と2倍ずつです。`1011` は 8+0+2+1 で11。このコースの部品は、ビットの並びを**下の桁から順に入れたリスト**で表します。

```python
[1, 1, 0, 1]   # 1×1 + 1×2 + 0×4 + 1×8 = 11
```

リストの番号 `i` がそのまま `2**i` の桁になるので、プログラムが素直になります。

## 1桁の足し算

2進数の1桁の足し算は4通りしかありません。

| a | b | 桁上がり | 和 |
|---|---|---|---|
| 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 |
| 1 | 0 | 0 | 1 |
| 1 | 1 | 1 | 0 |

和の列はXOR、桁上がりの列はANDです。**計算が、論理ゲートになりました。** この回路を半加算器と呼びます。

2桁目からは、下の桁からの桁上がりも足すので、入力が3つになります。これが全加算器です。半加算器を2個つないで、桁上がりをORでまとめれば作れます。

```
s1, c1 = 半加算器(a, b)
s,  c2 = 半加算器(s1, 桁上がり入力)
桁上がり出力 = c1 OR c2
```

## 並べれば何桁でも足せる

全加算器を1桁に1個ずつ並べ、桁上がりを隣へ渡していきます。桁上がりがさざ波のように伝わるので、リップルキャリー加算器と言います。下のビットを押して、桁上がりが伝わる様子を見てください。

{{w:adder}}

8ビットで表せるのは0〜255です。255に1を足すと、いちばん上から桁上がりがあふれて0に戻ります。C言語の `unsigned char` で起きる「オーバーフロー」は、この回路のふるまいがそのまま見えているものです。
@@deep もっと速い加算器
リップルキャリーでは、最悪の場合に桁上がりが32段すべてを伝わります。`0xFFFFFFFF + 1` がその例です。段数がそのまま遅れになるので、64ビットではさらに遅くなります。

速いCPUは、各桁について「ここで桁上がりが生まれる（generate = a AND b）」と「来た桁上がりを素通しする（propagate = a XOR b）」を先に計算し、桁上がりを木のようにまとめて求めます。桁数がnのとき、段数はおよそlog nで済みます。桁上げ先見加算器（carry-lookahead adder）や、Kogge-Stone加算器がこの仲間です。ゲートを多く使って時間を買う、という設計の典型です。
@@task
`adder.py` を完成させてください。

- `to_bits(n, width)`: 整数を、下の桁からのビット列（長さ `width`）にする
- `to_int(bits)`: その逆
- `half_adder(a, b)` と `full_adder(a, b, c)`: `(和, 桁上がり)` を返す。ゲートだけで作る
- `add_bits(xs, ys, carry)`: 同じ長さのビット列2本を足し、`(和のビット列, 最後の桁上がり)` を返す
@@code
from gates import NOT, AND, OR, XOR, MUX

def to_bits(n, width):
    """11, 4 -> [1, 1, 0, 1]（下の桁から）"""
<<<
    return [0] * width  # TODO: (n >> i) & 1 で i 桁目が取れる
===
    return [(n >> i) & 1 for i in range(width)]
>>>

def to_int(bits):
    """[1, 1, 0, 1] -> 11"""
<<<
    return 0  # TODO
===
    total = 0
    for i, b in enumerate(bits):
        total += b << i
    return total
>>>

def half_adder(a, b):
    """(和, 桁上がり)"""
<<<
    return 0, 0  # TODO
===
    return XOR(a, b), AND(a, b)
>>>

def full_adder(a, b, c):
    """(和, 桁上がり)"""
<<<
    return 0, 0  # TODO: 半加算器2個とOR
===
    s1, c1 = half_adder(a, b)
    s, c2 = half_adder(s1, c)
    return s, OR(c1, c2)
>>>

def add_bits(xs, ys, carry=0):
    """(和のビット列, 最後の桁上がり)"""
    out = []
<<<
    # TODO: 下の桁から順に full_adder を使い、carry を次の桁へ渡す
===
    for x, y in zip(xs, ys):
        s, carry = full_adder(x, y, carry)
        out.append(s)
>>>
    return out, carry

if __name__ == "__main__":
    a, b = 1234567, 7654321
    bits, carry = add_bits(to_bits(a, 32), to_bits(b, 32))
    print("%d + %d = %d" % (a, b, to_int(bits)))
    bits, carry = add_bits(to_bits(255, 8), to_bits(1, 8))
    print("8ビットで 255 + 1 =", to_int(bits), " あふれた桁上がり:", carry)
@@tests
import adder
from adder import *
import random

@test("整数とビット列の変換")
def _():
    eq(to_bits(11, 4), [1, 1, 0, 1], "to_bits(11, 4)")
    eq(to_bits(6, 8), [0, 1, 1, 0, 0, 0, 0, 0], "to_bits(6, 8)")
    eq(to_int([1, 1, 0, 1]), 11, "to_int([1, 1, 0, 1])")
    for n in (0, 1, 255, 0x80000000, 0xffffffff):
        eq(to_int(to_bits(n, 32)), n, "to_int(to_bits(%d, 32))" % n)

@test("半加算器")
def _():
    for a in (0, 1):
        for b in (0, 1):
            eq(tuple(half_adder(a, b)), ((a + b) % 2, (a + b) // 2), "half_adder(%d, %d)" % (a, b))

@test("全加算器")
def _():
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                eq(tuple(full_adder(a, b, c)), ((a + b + c) % 2, (a + b + c) // 2), "full_adder(%d, %d, %d)" % (a, b, c))

@test("ゲートだけで足している")
def _():
    import gates
    n = [0]
    real = gates.nand
    def counting(a, b):
        n[0] += 1
        return real(a, b)
    gates.nand = counting
    try:
        full_adder(1, 1, 1)
    finally:
        gates.nand = real
    ok(n[0] >= 9, "full_adder は、XOR・AND・OR などのゲートを使って作ってください")

@test("32ビットの足し算（ランダム100組）")
def _():
    for _ in range(100):
        a, b = random.getrandbits(32), random.getrandbits(32)
        s, c = add_bits(to_bits(a, 32), to_bits(b, 32))
        eq(to_int(s), (a + b) & 0xffffffff, "%d + %d" % (a, b))
        eq(c, (a + b) >> 32, "%d + %d の桁上がり" % (a, b))

@test("最初の桁上がり入力も足している")
def _():
    s, c = add_bits(to_bits(5, 8), to_bits(7, 8), 1)
    eq((to_int(s), c), (13, 0), "5 + 7 + 桁上がり1")
@@hint
`to_bits` は `[(n >> i) & 1 for i in range(width)]` と書けます。`to_int` は逆に、`b << i` を足し合わせます。
@@hint
`add_bits` のループは `for x, y in zip(xs, ys):` です。中で `s, carry = full_adder(x, y, carry)` と書くと、`carry` が自動的に次の桁へ渡ります。
@@quiz
8ビットの加算器で 200 + 100 を計算すると、出力の8ビットを数として読んだ値はいくつですか？
- [ ] 300
- [ ] 255
- [x] 44
> 300は8ビットに入りません。256を超えた分だけが残るので、300 − 256 = 44です。いちばん上の桁上がりは1になっています。
