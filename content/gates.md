@@goal NANDだけを使って、NOT・AND・OR・XOR・MUXを作ります。回路の語彙がそろいます。
@@body
前回作ったNANDが1種類あれば、**どんな論理回路でも作れます**。この性質を「機能的に完全」と言います。実際に確かめましょう。

## 入力をそろえるとNOTになる

NANDの両方の入力に同じ信号を入れると、0ならNAND(0,0)=1、1ならNAND(1,1)=0。反転、つまりNOTです。

そこからANDはすぐです。NANDは「ANDの反対」なので、もう一度反転すれば元に戻ります。

```
NOT a    = nand(a, a)
a AND b  = NOT nand(a, b)
```

## ド・モルガンの法則でORを作る

「AまたはB」は、「AでもなくBでもない、ということはない」と言い換えられます。式で書くと次のとおりです。

```
a OR b  =  NOT( (NOT a) AND (NOT b) )  =  nand(NOT a, NOT b)
```

ANDとORは、入力と出力を全部反転すると入れ替わります。これがド・モルガンの法則です。前回NANDとNORを作ったとき、直列と並列が上下で入れ替わっていたのも、同じ法則の現れです。

## XORは足し算の主役

XOR（排他的論理和）は、2つの入力が**違うときだけ1**になります。次のレッスンで見るとおり、1桁の足し算そのものです。NAND4個で作れます。下の図で信号の流れを追ってください。明るい線が1、暗い線が0です。

{{w:xor}}

中央のNANDの出力を左側の2個が共有しているのがコツです。素直にANDとORとNOTで組むと、もっと多くのNANDが必要になります。

## MUXは「もし〜なら」

MUX（マルチプレクサ）は、選択信号 `sel` で2つの入力のどちらを通すかを決めます。

| sel | 出力 |
|---|---|
| 0 | a |
| 1 | b |

プログラムの `if` にあたる回路です。ただし大きな違いがあります。プログラムの `if` は片方だけを実行しますが、回路では**両方の計算がいつも行われ**、最後にMUXが片方を選ぶだけです。このあと作るALUもCPUも、「全部計算して、必要なものをMUXで選ぶ」という形をしています。

## 数を数える理由

ゲートの数は、チップの面積、消費電力、値段に直結します。信号が通る段数は、クロックの速さの上限を決めます。1段ごとにわずかな遅れがあり、いちばん長い道を信号が通り終わるまで、次の計算を始められないからです。このいちばん長い道を、クリティカルパスと呼びます。
@@deep 74シリーズという部品
1960年代に登場した7400は、2入力NANDを4個入れたICです。7400番台には、NORの7402、NOTの7404、XORの7486などの仲間が並びます。1970年代には、これらを基板に何十個も並べてCPUを作ったコンピュータが実際に売られていました。いまも電子部品店で買えるので、ブレッドボードの上でこのレッスンの回路を組むこともできます。
@@task
`gates.py` を完成させてください。使ってよいのは `nand` と、自分で作ったゲートだけです。

| 関数 | 使ってよいNANDの数 |
|---|---|
| `NOT(a)` | 1 |
| `AND(a, b)` | 2 |
| `OR(a, b)` | 3 |
| `XOR(a, b)` | 4 |
| `MUX(sel, a, b)` | 4 |

テストは、真理値表と、使ったNANDの数の両方を調べます。`from nand import nand` で読み込まれるのは、前回あなたが作ったNANDです。
@@code
from nand import nand

def NOT(a):
<<<
    return 0  # TODO
===
    return nand(a, a)
>>>

def AND(a, b):
<<<
    return 0  # TODO
===
    return NOT(nand(a, b))
>>>

def OR(a, b):
<<<
    return 0  # TODO: ド・モルガンの法則
===
    return nand(NOT(a), NOT(b))
>>>

def XOR(a, b):
<<<
    return 0  # TODO: 図のとおりに4個で
===
    m = nand(a, b)
    return nand(nand(a, m), nand(b, m))
>>>

def MUX(sel, a, b):
    """sel が 0 なら a、1 なら b"""
<<<
    return 0  # TODO
===
    return nand(nand(a, NOT(sel)), nand(b, sel))
>>>

if __name__ == "__main__":
    print("a b  AND OR XOR")
    for a in (0, 1):
        for b in (0, 1):
            print(a, b, " ", AND(a, b), " ", OR(a, b), " ", XOR(a, b))
    print("MUX(0, a=1, b=0) =", MUX(0, 1, 0))
    print("MUX(1, a=1, b=0) =", MUX(1, 1, 0))
@@tests
import gates

real = gates.nand
count = 0
def counting(a, b):
    global count
    count += 1
    return real(a, b)

def check(f, table, limit, name):
    global count
    gates.nand = counting
    try:
        for args, y in table:
            count = 0
            eq(f(*args), y, "%s%s" % (name, args if len(args) > 1 else "(%d)" % args[0]))
            ok(count > 0, name + " の中で nand が使われていません")
            ok(count <= limit, "%s は NAND %d 個以内で作れます（いまは %d 個）" % (name, limit, count))
    finally:
        gates.nand = real

two = lambda f: [((a, b), f(a, b)) for a in (0, 1) for b in (0, 1)]

@test("NOT")
def _():
    check(gates.NOT, [((0,), 1), ((1,), 0)], 1, "NOT")

@test("AND")
def _():
    check(gates.AND, two(lambda a, b: a & b), 2, "AND")

@test("OR")
def _():
    check(gates.OR, two(lambda a, b: a | b), 3, "OR")

@test("XOR")
def _():
    check(gates.XOR, two(lambda a, b: a ^ b), 4, "XOR")

@test("MUX")
def _():
    check(gates.MUX, [((s, a, b), b if s else a) for s in (0, 1) for a in (0, 1) for b in (0, 1)], 4, "MUX")
@@hint
XORは、まず `m = nand(a, b)` を作り、それを2回使います。`nand(a, m)` と `nand(b, m)` の結果を、もう1個のNANDに入れてください。
@@hint
MUXは「(aかつselでない) または (bかつsel)」です。`x OR y = nand(NOT x, NOT y)` なので、`NOT(a AND NOT sel)` は `nand(a, NOT(sel))` と書けます。余分な反転が打ち消し合って4個に収まります。
@@quiz
`MUX(sel, a, b)` の回路で sel=0 のとき、bを計算している回路はどうなっていますか？
- [ ] 止まっていて、電気も使わない
- [x] 計算は行われているが、結果が選ばれない
- [ ] aの計算が終わるまで待っている
> 回路はいつも全部動いています。使わない部分のクロックや電源を止めて節電する技術（クロックゲーティング、パワーゲーティング）は、別に設計して入れるものです。
