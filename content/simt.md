@@goal 1つの命令で何十個ものデータを処理する、GPUの計算ユニットを作ります。
@@body
CPUは、少数の複雑な仕事を、できるだけ早く終わらせるように作られています。GPUは逆で、**大量の単純な仕事を、まとめて終わらせる**ように作られています。

## 1つの命令を、32人で

シェーダは、すべての点に対して同じプログラムを実行します。それなら、命令を読む回路とデコーダは1つでよく、計算する部分だけをたくさん並べれば済みます。

GPUは、スレッドを32個（NVIDIAの場合）ほどの束にして、1つの命令を全員で同時に実行します。この束をワープ、1人1人をレーンと呼びます。レジスタはレーンごとに別なので、**同じ命令でも、扱うデータは違います**。この方式がSIMT（Single Instruction, Multiple Threads）です。

{{w:simt}}

## 分かれ道に来たら

困るのは `if` です。

```
if (x < 0) x = -x;  else  x = x * 2;
```

命令を読む回路は1つしかないので、あるレーンはifの側、別のレーンはelseの側、と同時に進むことはできません。そこで**両方を順番に実行**し、関係のないレーンは、その間お休みにします。誰が働くかを示すビットの並びを、実行マスクと呼びます。

| 命令 | マスクの動き |
|---|---|
| `if r` | いまのマスクをスタックに積む。rが0でないレーンだけを残す |
| `else` | 「積んであったマスクのうち、ifで働かなかったレーン」に切り替える |
| `endif` | 積んであったマスクに戻す |

レーンの行き先が割れることを、ダイバージェンスと言います。片側に31人、もう片側に1人でも、両方の時間がかかります。GPUのプログラムで分岐をなるべく避けるのは、このためです。

## ループは、最後の1人を待つ

ループも同じです。`break` したレーンはマスクから外れ、休んで待ちます。**全員が抜けるまで**ループは続きます。回数がレーンごとに大きく違うと、ほとんどのレーンが休んでいる状態になります。

課題のプログラムは、点ごとに繰り返しの回数が違うマンデルブロ集合を描き、「働いていたレーンの割合」を測ります。
@@deep GPUはなぜAIに使われるのか
ニューラルネットワークの計算の大半は、行列の掛け算です。行列の掛け算は、`答え[i][j]` をそれぞれ独立に計算できる、分岐のない単純な繰り返しです。SIMTがもっとも得意とする形でした。

メモリの遅さを隠す方法も、CPUとは違います。CPUは大きなキャッシュで待ち時間を減らします。GPUは、待っているワープを置いておき、準備のできた別のワープに毎クロック切り替えます。1つ1つは待っていても、計算回路は休みません。数万のスレッドを用意するほど効率が上がる、という変わった性質は、ここから来ています。
@@task
`simt.py` を完成させてください。命令はタプルのリストです。レジスタは `r["x"][レーン]` のように、名前とレーン番号で読みます。

1. `alu`: 全レーンについて計算し、**マスクが1のレーンだけ**に書き込む
2. `if` / `else` / `endif`: 上の表のとおり
3. `break`: rが0でないレーンを、ループが終わるまで休ませる
4. `endloop`: まだ働いているレーンがいればループの先頭へ。いなければ、ループに入ったときのマスクに戻す

このレッスンでは、`break` は `if` の外で使うものとします。
@@code
OPS = {
    "add": lambda a, b: a + b, "sub": lambda a, b: a - b, "mul": lambda a, b: a * b,
    "lt": lambda a, b: 1 if a < b else 0, "gt": lambda a, b: 1 if a > b else 0,
}

class Warp:
    def __init__(self, lanes=32):
        self.n = lanes
        self.r = {"id": list(range(lanes))}   # レーンごとに違う値を持つ
        self.mask = [1] * lanes
        self.stack = []        # マスクを積む場所
        self.issued = 0        # 発行した命令の数
        self.worked = 0        # 働いたレーンの、のべ人数

    def value(self, x):
        """レジスタ名なら全レーン分の値、数なら同じ値を並べたもの"""
        return self.r[x] if isinstance(x, str) else [x] * self.n

    def alu(self, op, rd, a, b):
        va, vb, f = self.value(a), self.value(b), OPS[op]
        out = self.r.setdefault(rd, [0] * self.n)
<<<
        for i in range(self.n):
            out[i] = f(va[i], vb[i])   # TODO: 休んでいるレーンには書かない
===
        self.r[rd] = [f(x, y) if m else o for m, x, y, o in zip(self.mask, va, vb, out)]
>>>

    def run(self, program):
        pc = 0
        while pc < len(program):
            inst = program[pc]
            op = inst[0]
            pc += 1
            self.issued += 1
            self.worked += sum(self.mask)
            if op in OPS:
                self.alu(op, inst[1], inst[2], inst[3])
            elif op == "if":
                cond = self.value(inst[1])
<<<
                pass  # TODO: いまのマスクを積み、cond が真のレーンだけを残す
===
                self.stack.append(self.mask)
                self.mask = [1 if m and c else 0 for m, c in zip(self.mask, cond)]
>>>
            elif op == "else":
<<<
                pass  # TODO: 積んであるマスクのうち、if で働かなかったレーン
===
                self.mask = [1 if o and not m else 0 for o, m in zip(self.stack[-1], self.mask)]
>>>
            elif op == "endif":
<<<
                pass  # TODO
===
                self.mask = self.stack.pop()
>>>
            elif op == "loop":
                self.stack.append((self.mask, pc))   # 入ったときのマスクと、先頭の位置
            elif op == "break":
                cond = self.value(inst[1])
<<<
                pass  # TODO
===
                self.mask = [1 if m and not c else 0 for m, c in zip(self.mask, cond)]
>>>
            elif op == "endloop":
<<<
                self.stack.pop()  # TODO: まだ働いているレーンがいれば、先頭へ戻る
===
                if any(self.mask):
                    pc = self.stack[-1][1]
                else:
                    self.mask = self.stack.pop()[0]
>>>
            else:
                raise ValueError("知らない命令です: %s" % op)
        return self

    def utilization(self):
        """働いていたレーンの割合"""
        return self.worked / (self.issued * self.n)

# マンデルブロ集合: z = z*z + c を繰り返し、発散するまでの回数を数える
MANDELBROT = [
    ("add", "x", 0, 0), ("add", "y", 0, 0), ("add", "k", 0, 0),
    ("loop",),
    ("mul", "xx", "x", "x"), ("mul", "yy", "y", "y"),
    ("add", "s", "xx", "yy"), ("gt", "out", "s", 4), ("break", "out"),
    ("mul", "xy", "x", "y"), ("add", "xy", "xy", "xy"), ("add", "y", "xy", "cy"),
    ("sub", "x", "xx", "yy"), ("add", "x", "x", "cx"),
    ("add", "k", "k", 1), ("gt", "full", "k", 23), ("break", "full"),
    ("endloop",),
]

if __name__ == "__main__":
    from fb import Framebuffer
    fb = Framebuffer(96, 64)
    issued = worked = 0
    for y in range(64):
        for x in range(0, 96, 32):
            w = Warp(32)
            w.r["cx"] = [(x + i) / 32 - 2.2 for i in range(32)]
            w.r["cy"] = [(y - 32) / 26] * 32
            w.run(MANDELBROT)
            issued, worked = issued + w.issued, worked + w.worked
            for i in range(32):
                k = w.r["k"][i]
                fb.pset(x + i, y, 0x001820 if k > 23 else (min(255, k * 11) << 16 | min(255, 60 + k * 8) << 8 | max(0, 140 - k * 5)))
    fb.show()
    print("発行した命令: %d" % issued)
    print("働いていたレーン: %d%%" % (100 * worked // (issued * 32)))
    print("1スレッドずつなら、のべ %d 命令" % worked)
@@tests
from simt import *

@test("全レーンが同時に計算する")
def _():
    w = Warp(8).run([("mul", "a", "id", 10), ("add", "a", "a", 1)])
    eq(w.r["a"], [1, 11, 21, 31, 41, 51, 61, 71], "id * 10 + 1")
    eq(w.issued, 2, "発行した命令の数")

@test("if の中では、選ばれたレーンだけが書く")
def _():
    w = Warp(6).run([("add", "a", 0, 0), ("lt", "c", "id", 2), ("if", "c"), ("add", "a", "a", 7), ("endif",), ("add", "a", "a", 100)])
    eq(w.r["a"], [107, 107, 100, 100, 100, 100], "a")

@test("if と else")
def _():
    w = Warp(6).run([("sub", "x", "id", 3), ("lt", "c", "x", 0), ("if", "c"), ("sub", "x", 0, "x"), ("else",), ("mul", "x", "x", 2), ("endif",)])
    eq(w.r["x"], [3, 2, 1, 0, 2, 4], "負なら反転、そうでなければ2倍")
    eq(w.mask, [1] * 6, "終わったあとのマスク")

@test("入れ子の if")
def _():
    w = Warp(8).run([("add", "a", 0, 0), ("lt", "p", "id", 6), ("lt", "q", "id", 3),
        ("if", "p"), ("if", "q"), ("add", "a", "a", 1), ("else",), ("add", "a", "a", 2), ("endif",), ("add", "a", "a", 10), ("else",), ("add", "a", "a", 5), ("endif",)])
    eq(w.r["a"], [11, 11, 11, 12, 12, 12, 5, 5], "a")

@test("レーンごとに回数の違うループ")
def _():
    p = [("add", "k", 0, 0), ("loop",), ("gt", "d", "k", "id"), ("break", "d"), ("add", "k", "k", 1), ("endloop",), ("add", "k", "k", 100)]
    w = Warp(4).run(p)
    eq(w.r["k"], [101, 102, 103, 104], "k")
    eq(w.mask, [1] * 4, "ループを抜けたあとのマスク")

@test("ダイバージェンスで効率が下がる")
def _():
    w = Warp(4).run([("lt", "c", "id", 1), ("if", "c"), ("add", "a", 1, 1), ("add", "a", 1, 1), ("add", "a", 1, 1), ("endif",)])
    eq((w.issued, w.worked), (6, 12), "(発行した命令, のべ人数)")

@test("マンデルブロ集合の繰り返し回数")
def _():
    def count(cx, cy):
        x = y = 0
        for k in range(24):
            if x * x + y * y > 4:
                return k
            x, y = x * x - y * y + cx, 2 * x * y + cy
        return 24
    w = Warp(16)
    w.r["cx"] = [i / 5 - 2.1 for i in range(16)]
    w.r["cy"] = [0.3] * 16
    w.run(MANDELBROT)
    eq(w.r["k"], [count(i / 5 - 2.1, 0.3) for i in range(16)], "各レーンの回数")
@@hint
マスクつきの書き込みは `if self.mask[i]: out[i] = f(va[i], vb[i])` です。`rd` が材料と同じレジスタのとき（`add a, a, 1`）も、レーンごとに独立しているので問題ありません。
@@hint
`else` は、`self.stack[-1]`（ifに入る前のマスク）が1で、いまの `self.mask` が0のレーンを働かせます。ここではスタックを取り出さず、`endif` で取り出します。
@@hint
`endloop` では、`any(self.mask)` なら `pc = self.stack[-1][1]`。誰もいなければ `self.mask = self.stack.pop()[0]` で、入ったときの顔ぶれに戻します。
@@quiz
32レーンのうち31レーンがループを2回で抜け、1レーンだけが200回回りました。この束が終わるまでの時間は、およそ何回分ですか？
- [ ] 平均の約8回分
- [ ] 2回分
- [x] 200回分
> 全員がそろうまで先へ進めないので、いちばん遅いレーンに合わせることになります。似た仕事どうしを同じ束に集めると、速くなります。
