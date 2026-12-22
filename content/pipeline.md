@@goal 命令を流れ作業で重ねて実行し、待ち時間がどこで生まれるかを計算します。
@@body
前回のCPUは、1つの命令が全部終わってから、次に取りかかりました。洗濯にたとえると、洗う・乾かす・たたむが終わるまで、次の洗濯物を入れないやり方です。洗濯機が空いたらすぐ次を入れれば、ずっと早く片付きます。

## 5段の流れ作業

教科書でおなじみの、5段パイプラインを考えます。

| 段 | 名前 | すること |
|---|---|---|
| IF | フェッチ | 命令を読む |
| ID | デコード | 読み解き、レジスタを読む |
| EX | 実行 | ALUで計算する |
| MEM | メモリ | loadとstore |
| WB | 書き戻し | レジスタに書く |

1つの命令にかかる時間は変わりませんが、**毎クロック1つずつ命令が完成する**ようになります。N個の命令は、理想的にはN + 4クロックで終わります。

下の欄のプログラムを書き換えると、流れがどう変わるか見られます。

{{w:pipeline}}

## データハザード：答えがまだできていない

```asm
add a0, a1, a2
sub a3, a0, a4    # 直前の a0 を使う
```

`add` がa0をレジスタに書くのは5段目です。ところが `sub` は、その前に使いたい。そこで、書き戻しを待たずに、ALUの出力から直接次の命令へ渡す配線を加えます。これを**フォワーディング**と呼びます。計算命令どうしなら、待ち時間は0になります。

ただし、`lw` だけは間に合いません。値がメモリから届くのは4段目（MEM）の終わりで、直後の命令はそのとき、もう計算を始めていなければならないからです。**`lw` の直後の命令がその値を使うときは、1クロック待ちます**。ロード・ユース・ハザードと言います。

## 制御ハザード：次にどこを読むかわからない

分岐するかどうかは、3段目（EX）で決まります。それまでに、後ろの命令を2つ読み込んでしまっています。もし分岐したら、その2つは捨てなければなりません。**分岐が成立すると、2クロックの損**です。

ここでは「分岐しない」と決めつけて読み進める、いちばん単純な予測を使います。`jal` も、飛び先がEXで決まるとして、同じく2クロックの損とします。

## CPUの性能の式

```
実行時間 = 命令の数 × CPI × クロック周期
```

CPI（Cycles Per Instruction）は、1命令に平均何クロックかかるかです。段を細かく分ければクロックは速くできますが、分岐で捨てる命令も増えます。性能は、この3つの掛け算の綱引きです。
@@deep 予測して、先に走る
いまの高性能CPUは、分岐の結果を過去の履歴から予測し、多くのプログラムで95%以上を当てます。さらに、依存関係のない命令を順番を入れ替えて実行し（アウト・オブ・オーダー実行）、1クロックに何命令も同時に完成させます（スーパースカラ）。

2018年に公表された脆弱性Spectreは、この「予測して先に走る」仕組みを突いたものです。予測が外れて取り消された命令も、キャッシュの中には跡が残ります。その跡を時間で測ると、本来読めないデータを推測できてしまいました。速さのための工夫が安全性の境界を越えてしまった例で、対策はいまも続いています。
@@task
`pipeline.py` の `cycles(program)` を完成させてください。実行された順に並んだ命令のリストを受け取り、完了までのクロック数を返します。

1つの命令は `(種類, 行き先, [材料])` です。種類は `"alu"` `"load"` `"store"` `"branch"` `"taken"`（成立した分岐やジャンプ）のどれかです。

```python
("load", "t0", ["a0"])         # lw  t0, 0(a0)
("alu",  "t1", ["t0", "t2"])   # add t1, t0, t2
("taken", None, ["t1", "zero"])# 成立した bnez t1, ...
```

- 何もなければ、命令数 + 4 クロック（0個なら0）
- `load` の行き先を**直後の命令**が材料に使えば +1。ただし `zero` は除く
- `taken` ごとに +2。ただし**最後の命令**の場合は、後ろに待つ命令がないので +0

続けて `schedule(program)` を作ります。loadの直後の待ちを減らすために、**命令の順番を入れ替える**関数です。
@@code
def stalls(prev, cur):
    """prev の直後に cur を実行するとき、待つクロック数"""
<<<
    return 0  # TODO: ロード・ユース・ハザードなら 1、prev が taken なら 2
===
    if prev[0] == "taken":
        return 2
    if prev[0] == "load" and prev[1] != "zero" and prev[1] in cur[2]:
        return 1
    return 0
>>>

def cycles(program):
<<<
    return 0  # TODO
===
    if not program:
        return 0
    total = len(program) + 4
    for prev, cur in zip(program, program[1:]):
        total += stalls(prev, cur)
    return total
>>>

def can_swap(x, y):
    """隣り合う x, y を入れ替えても結果が変わらないか"""
    if x[0] in ("branch", "taken") or y[0] in ("branch", "taken"):
        return False                         # 分岐はまたがない
    if "store" in (x[0], y[0]) and x[0] in ("load", "store") and y[0] in ("load", "store"):
        return False                         # 同じ番地かもしれない
<<<
    return False  # TODO: y が x の答えを使う / x の材料を y が書き換える / 行き先が同じ、のどれでもないこと
===
    if x[1] is not None and x[1] in y[2]:
        return False
    if y[1] is not None and y[1] in x[2]:
        return False
    return x[1] is None or x[1] != y[1]
>>>

def schedule(program):
    """load の直後で待ちが出るとき、次の次の命令を間に入れてみる"""
    p = list(program)
    for i in range(len(p) - 2):
        if stalls(p[i], p[i + 1]) == 1 and can_swap(p[i + 1], p[i + 2]):
            trial = p[:i + 1] + [p[i + 2], p[i + 1]] + p[i + 3:]
            if cycles(trial) < cycles(p):
                p = trial
    return p

if __name__ == "__main__":
    prog = [
        ("load", "t0", ["a0"]),          # lw  t0, 0(a0)
        ("alu", "t1", ["t0", "a2"]),     # add t1, t0, a2   ← t0 を待つ
        ("load", "t2", ["a1"]),          # lw  t2, 0(a1)
        ("alu", "t3", ["t2", "a2"]),     # add t3, t2, a2   ← t2 を待つ
        ("alu", "t4", ["t1", "t3"]),     # add t4, t1, t3
        ("store", None, ["t4", "a0"]),   # sw  t4, 0(a0)
    ]
    new = schedule(prog)
    print("元の順番: %d クロック" % cycles(prog))
    print("並べ替え: %d クロック" % cycles(new))
    for kind, dst, src in new:
        print("  ", kind, dst or "-", src)
@@tests
from pipeline import *

A = lambda d, *s: ("alu", d, list(s))
L = lambda d, b: ("load", d, [b])
S = lambda v, b: ("store", None, [v, b])
T = ("taken", None, ["t0", "zero"])
B = ("branch", None, ["t0", "zero"])

@test("依存がなければ 命令数 + 4")
def _():
    eq(cycles([]), 0, "命令なし")
    eq(cycles([A("t0", "a0")]), 5, "1命令")
    eq(cycles([A("t%d" % i, "a0") for i in range(6)]), 10, "6命令")

@test("計算どうしはフォワーディングで待たない")
def _():
    eq(cycles([A("t0", "a0"), A("t1", "t0"), A("t2", "t1")]), 7, "数珠つなぎの3命令")

@test("ロード・ユース・ハザードは +1")
def _():
    eq(cycles([L("t0", "a0"), A("t1", "t0")]), 7, "load の直後に使う")
    eq(cycles([L("t0", "a0"), A("t5", "a1"), A("t1", "t0")]), 7, "1つ間をあけて使う")
    eq(cycles([L("zero", "a0"), A("t1", "zero")]), 6, "zero への load")
    eq(cycles([L("t0", "a0"), S("t0", "a1")]), 7, "load した値をすぐ store")

@test("成立した分岐は +2、不成立は +0")
def _():
    eq(cycles([A("t0", "a0"), T, A("t1", "a0")]), 9, "成立した分岐")
    eq(cycles([A("t0", "a0"), B, A("t1", "a0")]), 7, "不成立の分岐")
    eq(cycles([A("t0", "a0"), T]), 6, "最後が分岐")

@test("入れ替えてよいかの判定")
def _():
    ok(can_swap(A("t0", "a0"), A("t1", "a1")), "無関係な2命令は入れ替えられます")
    ok(not can_swap(A("t0", "a0"), A("t1", "t0")), "後ろが前の答えを使うときは入れ替えられません")
    ok(not can_swap(A("t1", "t0"), A("t0", "a0")), "前の材料を後ろが書き換えるときは入れ替えられません")
    ok(not can_swap(A("t0", "a0"), A("t0", "a1")), "行き先が同じときは入れ替えられません")
    ok(can_swap(A("t0", "a0"), L("t1", "a1")), "計算と無関係な load は入れ替えられます")

@test("並べ替えで待ちが減る")
def _():
    p = [L("t0", "a0"), A("t1", "t0", "a2"), L("t2", "a1"), A("t3", "t2", "a2"), A("t4", "t1", "t3"), S("t4", "a0")]
    eq(cycles(p), 12, "並べ替える前")
    q = schedule(p)
    eq(sorted([str(x) for x in q]), sorted([str(x) for x in p]), "並べ替えたあとの命令の顔ぶれ")
    eq(cycles(q), 10, "並べ替えたあと")
@@hint
`cycles` は、`len(program) + 4` に、隣り合う2命令ごとの `stalls(prev, cur)` を足せば求まります。`zip(program, program[1:])` で隣どうしを取り出せます。最後の命令が分岐でも、後ろに相手がいないので、自然に0になります。
@@hint
`can_swap` は、x[1]（xの行き先）がy[2]に含まれるか、y[1]がx[2]に含まれるか、x[1]とy[1]が同じか、の3つを調べます。行き先が `None` の命令（store）に注意してください。
@@quiz
コンパイラが命令の順番を入れ替えることがあるのは、なぜですか？
- [ ] プログラムを短くして、メモリを節約するため
- [x] 待ち時間に無関係な命令を入れて、パイプラインの空きを埋めるため
- [ ] 逆アセンブルされにくくするため
> このレッスンの `schedule` がしていることです。結果が変わらない範囲で並べ替えるので、データの依存関係を正確に調べる必要があります。
