@@goal 遅いメモリと速いCPUの差を埋めるキャッシュを作り、同じ計算でも書き方で速さが変わることを確かめます。
@@body
CPUとメモリの速さは、大きく開いています。CPUが1クロックで足し算をする間に、メインメモリから値が届くには、100クロックから数百クロックかかります。毎回待っていたら、CPUはほとんどの時間を寝て過ごすことになります。

## 手元に置いておく

本棚に本を取りに行くのに時間がかかるなら、よく使う本を机に積んでおけばよい。これがキャッシュです。うまくいくのは、プログラムのメモリの使い方に偏りがあるからです。

- **時間的局所性**: 一度使った場所は、またすぐ使うことが多い（ループの変数など）
- **空間的局所性**: 使った場所の隣も、すぐ使うことが多い（配列など）

隣も使うことを見越して、キャッシュは1バイトずつではなく、**ライン**と呼ぶまとまり（多くのCPUで64バイト）ごとに読み込みます。

## 番地を3つに分ける

どこに置いたかをすぐ見つけられるように、置き場所を番地で決めてしまいます。いちばん単純なのが、ダイレクトマップ方式です。

{{w:cache}}

- **オフセット**: ラインの中の何バイト目か
- **インデックス**: 何番のラインに置くか
- **タグ**: 残りの上の桁。そこに入っているのが、本当に欲しい番地のものかを確かめる札

読むときは、インデックスの場所を1か所だけ見て、有効で、タグが一致すれば**ヒット**です。違えば**ミス**で、メモリから1ライン分を読み込んで置き換えます。

## 平均でどれだけかかるか

```
平均アクセス時間 = ヒット時間 + ミス率 × ミスの損失
```

ヒットが1クロック、ミスの損失が100クロックのとき、ミス率が10%なら11クロック、1%なら2クロックです。たった9%の差が、5倍以上の差になります。

## 二次元配列は、横に読む

C言語やPythonの一般的な二次元配列は、横一列がメモリ上で連続しています。横に読み進めれば、1回のミスで読み込んだラインの続きを使えます。縦に読むと、1つごとに別のラインに飛び、毎回ミスになることがあります。計算の回数は同じなのに、です。課題で実際に数えます。
@@deep 衝突と、組（ウェイ）
ダイレクトマップには弱点があります。インデックスが同じ2つの番地を交互に使うと、互いに追い出し合って、キャッシュがいくら空いていてもミスし続けます。

そこで、1つのインデックスに置き場所を複数用意します。4か所なら4ウェイ・セットアソシアティブと言います。どれを追い出すかは、いちばん長く使っていないもの（LRU）を選ぶのが基本です。いまのCPUは、32〜64KBほどのL1、1MB前後のL2、数十MBのL3と、速さと大きさの違うキャッシュを重ねています。L1が8〜12ウェイ程度なのは、比べるタグの数を増やすほど、読む時間も電力も増えるからです。
@@task
`cache.py` を完成させてください。

1. `Cache(lines, line_size)`: ダイレクトマップ。どちらも2の累乗
   - `split(addr)`: `(タグ, インデックス, オフセット)` を返す
   - `access(addr)`: ヒットなら `True`、ミスなら読み込んだことにして `False`。`hits` と `misses` を数える
2. `average_time(cache, hit_time, penalty)`: 平均アクセス時間
3. `row_first(n)` と `column_first(n)`: n×nの配列（1要素4バイト、0番地から横に連続）を、横から順／縦から順に全部読むときの番地のリスト
4. `blocked(n, b)`: b×bの小さな区画ごとに読む番地のリスト。行列の計算でよく使う工夫です
@@code
class Cache:
    def __init__(self, lines, line_size):
        self.lines = lines
        self.line_size = line_size
        self.tags = [None] * lines   # None は「まだ何も入っていない」
        self.hits = 0
        self.misses = 0

    def split(self, addr):
        """(タグ, インデックス, オフセット)"""
<<<
        return 0, 0, 0  # TODO
===
        offset = addr % self.line_size
        number = addr // self.line_size      # 何番目のラインか
        return number // self.lines, number % self.lines, offset
>>>

    def access(self, addr):
        tag, index, offset = self.split(addr)
<<<
        return False  # TODO
===
        if self.tags[index] == tag:
            self.hits += 1
            return True
        self.tags[index] = tag
        self.misses += 1
        return False
>>>

def average_time(cache, hit_time=1, penalty=100):
<<<
    return 0  # TODO
===
    return hit_time + cache.misses / (cache.hits + cache.misses) * penalty
>>>

def row_first(n):
    return [(y * n + x) * 4 for y in range(n) for x in range(n)]

def column_first(n):
<<<
    return []  # TODO: 縦から順に
===
    return [(y * n + x) * 4 for x in range(n) for y in range(n)]
>>>

def blocked(n, b):
<<<
    return []  # TODO: 区画の左上 (by, bx) を b ずつ進め、その中を横から順に
===
    out = []
    for by in range(0, n, b):
        for bx in range(0, n, b):
            for y in range(by, min(by + b, n)):
                for x in range(bx, min(bx + b, n)):
                    out.append((y * n + x) * 4)
    return out
>>>

def measure(addresses, lines=16, line_size=64):
    c = Cache(lines, line_size)
    for a in addresses:
        c.access(a)
    return c

if __name__ == "__main__":
    n = 64
    print("%d x %d の配列を全部読む（キャッシュは 1KB）" % (n, n))
    for name, addrs in (("横から順", row_first(n)), ("縦から順", column_first(n)), ("8x8 ごと", blocked(n, 8))):
        c = measure(addrs)
        if c.hits + c.misses:
            print("  %s: ミス %4d 回, 平均 %.1f クロック" % (name, c.misses, average_time(c)))
@@tests
from cache import *

@test("番地を3つに分ける")
def _():
    c = Cache(16, 64)
    eq(tuple(c.split(0)), (0, 0, 0), "split(0)")
    eq(tuple(c.split(70)), (0, 1, 6), "split(70)")
    eq(tuple(c.split(0x12345)), (0x12345 >> 10, (0x12345 >> 6) & 15, 0x12345 & 63), "split(0x12345)")

@test("ヒットとミス")
def _():
    c = Cache(4, 16)
    eq([c.access(a) for a in (0, 4, 15, 16, 0, 64, 0)], [False, True, True, False, True, False, False], "0,4,15,16,0,64,0 番地")
    eq((c.hits, c.misses), (3, 4), "(ヒット, ミス)")

@test("平均アクセス時間")
def _():
    c = Cache(4, 16)
    for a in range(0, 64, 4):
        c.access(a)
    eq(average_time(c, 1, 100), 26.0, "ミス率25%")

@test("横に読むと速い")
def _():
    c = measure(row_first(64))
    eq((c.hits, c.misses), (3840, 256), "横から順の (ヒット, ミス)")

@test("縦に読むと毎回ミスする")
def _():
    a = column_first(64)
    eq(sorted(a), row_first(64), "column_first(64) が読む番地の集合")
    eq(a[:3], [0, 256, 512], "column_first(64) の最初の3つ")
    eq(measure(a).misses, 4096, "縦から順のミス")

@test("区画ごとに読む")
def _():
    a = blocked(64, 8)
    eq(sorted(a), row_first(64), "blocked(64, 8) が読む番地の集合")
    eq(a[7:10], [28, 256, 260], "blocked(64, 8) の8〜10番目")
@@hint
`addr // line_size` が、メモリ全体を区切ったときの「何番目のラインか」です。それを `lines` で割った余りがインデックス、商がタグになります。どちらも2の累乗なので、回路では割り算ではなく、線を切り分けるだけで済みます。
@@hint
`blocked` は4重ループです。外側の2つで区画の左上を、内側の2つで区画の中を回します。`min(by + b, n)` としておくと、nがbで割り切れないときも安全です。
@@quiz
配列の要素を1つおきに（8バイト間隔で）読んだら、全部読むときの半分の回数で済みました。時間も半分になるでしょうか？
- [ ] なる。回数が半分だから
- [x] ならないことが多い。読み込むラインの数はほとんど変わらないから
- [ ] かえって2倍になる
> 64バイトのラインに要素が16個入ります。1つおきでも、すべてのラインを1回ずつ読み込む必要があり、ミスの回数は同じです。時間の大半がミスの待ち時間なら、合計はあまり縮みません。
