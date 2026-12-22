@@goal 3つの頂点から、その内側の点をすべて見つけて塗ります。GPUのいちばん基本の仕事です。
@@body
ゲームの画面は、何百万個もの三角形でできています。四角形でも円でもなく三角形なのは、**3点は必ず1つの平面に乗る**からです。4点だと、ねじれることがあります。

三角形を点の集まりに変える処理を、ラスタライズと呼びます。

## 線のどちら側にいるか

鍵は、1つの式です。点pが、aからbへ向かう線のどちら側にあるかを調べます。

```
edge(a, b, p) = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
```

正なら片側、負なら反対側、0なら線の上です。三角形の3辺について調べて、**3つとも0以上なら内側**です。頂点を動かしてみてください。

{{w:raster}}

この式には、もう1つ意味があります。値は、a、b、pの3点が作る三角形の**面積の2倍**です。

## 頂点の順番

3つとも0以上、が成り立つのは、頂点が画面上で時計回りに並んでいるときです（yが下向きの座標なので）。逆回りだと、3つとも負になります。順番が逆なら、2つの頂点を入れ替えてから塗ります。

本物のGPUは、逆回りを「裏側を向いた面」と見なして、描かずに捨てることができます。閉じた物体では、およそ半分の三角形を省けます。

## 色を混ぜる：重心座標

3つのedgeの値を、全体の面積で割ると、足して1になる3つの重みが得られます。

```
wa = edge(b, c, p) / 面積      ← 頂点 a の重み（a の向かいの辺）
wb = edge(c, a, p) / 面積
wc = edge(a, b, p) / 面積
```

頂点aの上ではwaが1、向かいの辺の上では0です。この重みで混ぜれば、色も、奥行きも、光の向きも、頂点から内側へなめらかに広げられます。次の次のレッスンのシェーダは、これをそのまま使います。

## 四角い範囲だけを調べる

画面全体の点を調べるのは無駄なので、三角形を囲む長方形（バウンディングボックス）の中だけを調べます。各点の判定は、ほかの点と**完全に独立**しています。だから、何千個もの計算ユニットで同時に行えます。GPUが並列なのは、解く問題がもともと並列だからです。
@@deep 隙間も重なりも作らない規則
2つの三角形が辺を共有しているとき、辺の真上の点は両方に含まれます。半透明の絵では、そこだけ2回塗られて線が見えてしまいます。かといって「0は含まない」とすると、隙間が空きます。

GPUは「左の辺と上の辺の上の点だけを含む」という規則（トップレフト・ルール）で、必ずどちらか一方だけが塗るようにしています。また、座標は1/256画素などの固定小数点の整数に丸めてから計算し、誤差で穴が空くのを防いでいます。
@@task
`raster.py` を完成させてください。頂点は `(x, y)`、色は `0xRRGGBB` です。

1. `edge(a, b, p)`: 上の式
2. `bounds(fb, a, b, c)`: 三角形を囲む範囲 `(x0, y0, x1, y1)`。画面の内側に切り詰める（両端を含む）
3. `triangle(fb, a, b, c, color)`: 1色で塗る。どちら回りでも塗れるようにする
4. `mix(ca, cb, cc, wa, wb, wc)`: 3色を重みで混ぜ、`triangle_smooth` で使う

ここで作る `triangle` は、最後に組み立てるマシンの**GPUそのもの**になります。
@@code
from fb import Framebuffer

def edge(a, b, p):
<<<
    return 0  # TODO
===
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
>>>

def bounds(fb, a, b, c):
    """三角形を囲む範囲を、画面の中に切り詰めて返す"""
<<<
    return 0, 0, fb.w - 1, fb.h - 1  # TODO: いまは画面全体。遅い
===
    return (max(0, min(a[0], b[0], c[0])), max(0, min(a[1], b[1], c[1])),
            min(fb.w - 1, max(a[0], b[0], c[0])), min(fb.h - 1, max(a[1], b[1], c[1])))
>>>

def triangle(fb, a, b, c, color):
<<<
    # TODO: edge(a, b, c) が負なら b と c を入れ替える
    # TODO: 範囲の中の点 (x, y) について、3つの edge がすべて 0 以上なら塗る
    pass
===
    if edge(a, b, c) < 0:
        b, c = c, b
    x0, y0, x1, y1 = bounds(fb, a, b, c)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            p = (x, y)
            if edge(a, b, p) >= 0 and edge(b, c, p) >= 0 and edge(c, a, p) >= 0:
                fb.pset(x, y, color)
>>>

def mix(ca, cb, cc, wa, wb, wc):
    """3つの色を重みで混ぜる。結果は 0xRRGGBB"""
<<<
    return ca  # TODO: 赤・緑・青を別々に混ぜる
===
    out = 0
    for shift in (16, 8, 0):
        v = ((ca >> shift) & 255) * wa + ((cb >> shift) & 255) * wb + ((cc >> shift) & 255) * wc
        out |= min(255, int(v + 0.5)) << shift
    return out
>>>

def triangle_smooth(fb, a, b, c, ca, cb, cc):
    """頂点ごとの色を、内側へなめらかに広げる"""
    area = edge(a, b, c)
    if area == 0:
        return
    if area < 0:
        b, c, cb, cc, area = c, b, cc, cb, -area
    x0, y0, x1, y1 = bounds(fb, a, b, c)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            p = (x, y)
            wa, wb, wc = edge(b, c, p), edge(c, a, p), edge(a, b, p)
            if wa >= 0 and wb >= 0 and wc >= 0:
                fb.pset(x, y, mix(ca, cb, cc, wa / area, wb / area, wc / area))

if __name__ == "__main__":
    fb = Framebuffer()
    fb.clear(0x002430)
    triangle_smooth(fb, (10, 88), (64, 6), (118, 88), 0xff4040, 0xffe040, 0x40a0ff)
    triangle(fb, (100, 8), (122, 8), (111, 26), 0xffffff)
    fb.show()
    print("三角形の面積:", edge((10, 88), (64, 6), (118, 88)) / 2)
@@tests
from raster import *

def lit(fb):
    return [(x, y) for y in range(fb.h) for x in range(fb.w) if fb.get(x, y)]

@test("edge の符号と面積")
def _():
    eq(edge((0, 0), (10, 0), (5, 5)), 50, "edge((0,0), (10,0), (5,5))")
    eq(edge((0, 0), (10, 0), (5, -5)), -50, "edge((0,0), (10,0), (5,-5))")
    eq(edge((0, 0), (10, 10), (4, 4)), 0, "線の上の点")

@test("囲む範囲を画面で切り詰める")
def _():
    f = Framebuffer(20, 10)
    eq(tuple(bounds(f, (3, 2), (8, 7), (5, 1))), (3, 1, 8, 7), "画面の中の三角形")
    eq(tuple(bounds(f, (-5, -5), (50, 4), (3, 30))), (0, 0, 19, 9), "はみ出した三角形")

@test("直角三角形を塗る")
def _():
    f = Framebuffer(8, 8)
    triangle(f, (0, 0), (4, 0), (0, 4), 0xffffff)
    eq(lit(f), [(x, y) for y in range(5) for x in range(5 - y)], "塗られた点")

@test("逆回りでも同じ形になる")
def _():
    f, g = Framebuffer(20, 20), Framebuffer(20, 20)
    triangle(f, (2, 3), (17, 6), (8, 16), 0xffffff)
    triangle(g, (2, 3), (8, 16), (17, 6), 0xffffff)
    ok(len(lit(f)) > 60, "塗られた点が少なすぎます")
    eq(lit(f), lit(g), "頂点を逆順にしたとき塗られた点")

@test("画面からはみ出しても安全")
def _():
    f = Framebuffer(10, 10)
    triangle(f, (-20, -20), (40, -20), (-20, 40), 0x00ff00)
    eq(len(lit(f)), 100, "全体を覆う三角形で塗られた点の数")

@test("色がなめらかに混ざる")
def _():
    eqx(mix(0xff0000, 0x00ff00, 0x0000ff, 1, 0, 0), 0xff0000, "重み (1, 0, 0)")
    eqx(mix(0xff0000, 0x00ff00, 0x0000ff, 0.5, 0.5, 0), 0x808000, "重み (0.5, 0.5, 0)")
    f = Framebuffer(32, 32)
    triangle_smooth(f, (0, 0), (30, 0), (0, 30), 0xff0000, 0x00ff00, 0x0000ff)
    eqx(f.get(0, 0), 0xff0000, "頂点 a の色")
    eqx(f.get(30, 0), 0x00ff00, "頂点 b の色")
    eqx(f.get(10, 10), 0x555555, "重心の色")
@@hint
`triangle` の中心は、`if edge(a, b, p) >= 0 and edge(b, c, p) >= 0 and edge(c, a, p) >= 0:` です。辺を a→b→c→a と、同じ向きに一周させてください。
@@hint
`mix` は、`for shift in (16, 8, 0):` で赤、緑、青を順に取り出し、`((ca >> shift) & 255) * wa + ...` を計算して、同じ位置に戻します。小数は `int(v + 0.5)` で四捨五入します。
@@quiz
重心座標で、点が辺bcのちょうど真ん中にあるとき、(wa, wb, wc) はいくつですか？
- [ ] (1/3, 1/3, 1/3)
- [x] (0, 1/2, 1/2)
- [ ] (1, 0, 0)
> 向かいの辺の上では、その頂点の重みが0になります。(1/3, 1/3, 1/3) になるのは重心です。
