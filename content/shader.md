@@goal 手前と奥を正しく描き分け、光の当たり方を点ごとに計算して、立体に見せます。
@@body
三角形をただ順番に塗ると、後から塗ったものが上に重なります。奥にあるはずの面が、手前に見えてしまうかもしれません。

## Zバッファ：点ごとに奥行きを覚える

画面と同じ大きさの、もう1枚のメモリを用意します。各点に、**いま描いてある色の奥行き**を記録しておきます。新しい点を描く前に比べて、手前なら色と奥行きの両方を書き換え、奥なら何もしません。

```
if z < depth[x, y]:
    depth[x, y] = z
    color[x, y] = 色
```

三角形をどの順番で描いても、正しい絵になります。物体どうしが突き刺さっていても平気です。

{{w:zbuffer}}

最初は、奥行きを「いちばん遠い値」で埋めておきます。この方法は1974年に発表され、当時は大量のメモリが必要なために「力ずくで、ばかばかしく高くつく方法」と評されました。メモリが安くなったいまでは、すべてのGPUに専用の回路として入っています。

## シェーダ：点の色を決める小さなプログラム

点の色を決める処理を、固定の回路ではなく、プログラムにしたものがフラグメントシェーダです。1つの点について、**自分の情報だけを受け取り、色を返す関数**として書きます。

```python
def shade(normal):          # 面の向き
    ...
    return color
```

隣の点の結果を読めない、という制限が大事です。独立しているからこそ、何千個もの点を同時に処理できます。GLSL、HLSL、WGSLといったシェーダ言語も、この形をしています。

## ランバートの余弦則

面が光のほうを向いているほど明るく、横を向くほど暗くなります。面の向き（法線）をN、光の来る方向をLとすると、明るさは2つの内積です。どちらも長さ1にそろえておきます。

```
明るさ = max(0, N・L)
```

面が斜めになると、同じ量の光がより広い範囲に広がって薄まる。その割合が、ちょうど角度の余弦（コサイン）になります。負になるのは光が裏から当たっているときなので、0にします。これだけだと影の側が真っ黒になるので、まわりから回り込む光として、一定の明るさ（環境光）を足します。

頂点の法線を重心座標で混ぜ、**点ごとに**内積を計算すると、少ない三角形でも丸く見えます。
@@deep 透視投影と、重みの補正
画面の上で等間隔の点は、3Dの面の上では等間隔ではありません。遠い側ほど、1点がより広い範囲を受け持ちます。そのため、画面上の重心座標で単純に混ぜると、斜めの面に貼った模様がゆがみます。初代プレイステーションの床の模様が、カメラを動かすとうねって見えたのは、この補正を行う回路がなかったためです。

正しくするには、混ぜたい値と1をそれぞれwで割ってから混ぜ、最後に「混ぜた1/w」で割り戻します。奥行きzは、行列を通したあとの値（z/w）なら画面上でまっすぐ変化するので、そのまま混ぜて構いません。このレッスンの法線は、なめらかに変わる量なので、補正を省いています。
@@task
`shader.py` を完成させてください。頂点は `(x, y, z, 法線)` です。

1. `dot(a, b)` と `normalize(v)`
2. `lambert(normal, light, color)`: 明るさ = 0.15 + 0.85 × max(0, N・L)。色の各成分に掛けて返す。normalは混ぜた結果で長さが1でないので、最初に `normalize` する
3. `DepthBuffer.test(x, y, z)`: 手前なら記録を更新して `True`、そうでなければ `False`
4. `draw(...)`: 三角形の中の各点で、zと法線を混ぜ、奥行きの検査を通ったらシェーダを呼ぶ

「実行」で、ドーナツが描かれます。
@@code
import math
from fb import Framebuffer
from raster import edge, bounds
from transform import mat_vec, mat_mul, translate, rotate_x, rotate_y, perspective, to_screen

def dot(a, b):
<<<
    return 0  # TODO
===
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
>>>

def normalize(v):
    """長さを1にそろえる"""
<<<
    return v  # TODO
===
    n = math.sqrt(dot(v, v))
    return (v[0] / n, v[1] / n, v[2] / n)
>>>

def lambert(normal, light, color):
<<<
    return color  # TODO
===
    k = 0.15 + 0.85 * max(0, dot(normalize(normal), light))
    r, g, b = (color >> 16) & 255, (color >> 8) & 255, color & 255
    return int(r * k) << 16 | int(g * k) << 8 | int(b * k)
>>>

class DepthBuffer:
    def __init__(self, w, h):
        self.w = w
        self.z = [1e9] * (w * h)    # いちばん遠い値で始める

    def test(self, x, y, z):
        """z が手前なら記録を書き換えて True"""
<<<
        return True  # TODO
===
        i = y * self.w + x
        if z < self.z[i]:
            self.z[i] = z
            return True
        return False
>>>

def draw(fb, depth, a, b, c, shader):
    """頂点は (x, y, z, 法線)。shader(法線) が色を返す"""
    area = edge(a, b, c)
    if area <= 0:
        return                      # 裏向きの面は描かない
    x0, y0, x1, y1 = bounds(fb, a, b, c)
    na, nb, nc = a[3], b[3], c[3]
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            p = (x, y)
            wa, wb, wc = edge(b, c, p), edge(c, a, p), edge(a, b, p)
            if wa < 0 or wb < 0 or wc < 0:
                continue
            wa, wb, wc = wa / area, wb / area, wc / area
<<<
            # TODO: z と法線 n を重みで混ぜる
            # TODO: depth.test を通ったら fb.pset(x, y, shader(n))
===
            z = a[2] * wa + b[2] * wb + c[2] * wc
            if depth.test(x, y, z):
                n = (na[0] * wa + nb[0] * wb + nc[0] * wc,
                     na[1] * wa + nb[1] * wb + nc[1] * wc,
                     na[2] * wa + nb[2] * wb + nc[2] * wc)
                fb.pset(x, y, shader(n))
>>>

def torus(big=1.0, small=0.45, m=18, n=10):
    """ドーナツの (頂点, 法線) と三角形"""
    pts, tris = [], []
    for i in range(m):
        u = 2 * math.pi * i / m
        for j in range(n):
            v = 2 * math.pi * j / n
            nx, ny, nz = math.cos(v) * math.cos(u), math.sin(v), math.cos(v) * math.sin(u)
            pts.append(((big * math.cos(u) + small * nx), small * ny, (big * math.sin(u) + small * nz), (nx, ny, nz)))
            a, b = i * n + j, ((i + 1) % m) * n + j
            c, d = ((i + 1) % m) * n + (j + 1) % n, i * n + (j + 1) % n
            tris += [(a, b, c), (a, c, d)]
    return pts, tris

def render(fb, angle, color=0xffb050):
    model = mat_mul(translate(0, 0, 4), mat_mul(rotate_x(-0.9), rotate_y(angle)))
    mvp = mat_mul(perspective(2.4, fb.w / fb.h), model)
    light = normalize((-0.5, 0.8, -0.7))
    pts, tris = torus()
    done = []
    for x, y, z, nrm in pts:
        sx, sy, sz = to_screen(mat_vec(mvp, [x, y, z, 1]), fb.w, fb.h)
        done.append((sx, sy, sz, mat_vec(model, list(nrm) + [0])[:3]))   # 法線は w=0 で回転だけ
    depth = DepthBuffer(fb.w, fb.h)
    for i, j, k in tris:
        draw(fb, depth, done[i], done[j], done[k], lambda n: lambert(n, light, color))
    return len(tris)

if __name__ == "__main__":
    fb = Framebuffer()
    for f in range(4):
        fb.clear(0x002430)
        n = render(fb, f * 0.09)
        fb.show()
    print("三角形 %d 個" % n)
@@tests
from shader import *

def near(a, b):
    return abs(a - b) < 1e-4

@test("内積と正規化")
def _():
    eq(dot((1, 2, 3), (4, 5, 6)), 32, "dot((1,2,3), (4,5,6))")
    v = normalize((0, 3, 4))
    ok(near(v[0], 0) and near(v[1], 0.6) and near(v[2], 0.8), "normalize((0,3,4)) は (0, 0.6, 0.8) のはずですが %s でした" % (v,))

@test("ランバートの明るさ")
def _():
    def bright(n):
        return lambert(n, (0, 0, -1), 0xc8c8c8) & 255
    ok(abs(bright((0, 0, -1)) - 200) <= 1, "正面から光が当たる面は 200 のはずですが %d でした" % bright((0, 0, -1)))
    ok(abs(bright((0, 0, -9)) - 200) <= 1, "法線の長さが1でないときも 200 のはずですが %d でした" % bright((0, 0, -9)))
    ok(abs(bright((0, 1, 0)) - 30) <= 1, "真横の面は 30 のはずですが %d でした" % bright((0, 1, 0)))
    ok(abs(bright((0, 0, 1)) - 30) <= 1, "裏の面は 30 のはずですが %d でした" % bright((0, 0, 1)))
    c = lambert((0, 0, -1), (0, 0, -1), 0xff8000)
    ok((c >> 16) >= 0xfe and (c >> 8 & 255) in (0x7f, 0x80) and c & 255 == 0, "0xff8000 の面は色あいが変わらないはずですが %06x でした" % c)

@test("奥行きの検査")
def _():
    d = DepthBuffer(4, 4)
    eq([d.test(1, 2, z) for z in (0.5, 0.8, 0.5, 0.2, 0.3)], [True, False, False, True, False], "z = 0.5, 0.8, 0.5, 0.2, 0.3")
    eq(d.test(2, 1, 0.9), True, "別の点")

def scene(order):
    f, d = Framebuffer(24, 24), DepthBuffer(24, 24)
    near_tri = [(2, 2, 0.2, (0, 0, -1)), (20, 2, 0.2, (0, 0, -1)), (2, 20, 0.2, (0, 0, -1))]
    far_tri = [(2, 2, 0.7, (0, 0, -1)), (22, 2, 0.7, (0, 0, -1)), (2, 22, 0.7, (0, 0, -1))]
    for t in order:
        tri, col = (near_tri, 0xff0000) if t == "n" else (far_tri, 0x0000ff)
        draw(f, d, tri[0], tri[1], tri[2], lambda n: col)
    return f

@test("描く順番によらず、手前が見える")
def _():
    a, b = scene("nf"), scene("fn")
    eqx(a.get(5, 5), 0xff0000, "手前を先に描いたとき (5, 5)")
    eqx(b.get(5, 5), 0xff0000, "奥を先に描いたとき (5, 5)")
    eqx(a.get(21, 2), 0x0000ff, "奥だけが見える (21, 2)")
    ok(a.buf == b.buf, "描く順番で絵が変わってしまいました")

@test("三角形の内側で z が混ざる")
def _():
    f, d = Framebuffer(24, 24), DepthBuffer(24, 24)
    n = (0, 0, -1)
    draw(f, d, (0, 0, 0.0, n), (20, 0, 1.0, n), (0, 20, 0.0, n), lambda v: 1)
    ok(near(d.z[10], 0.5), "(10, 0) の奥行きは 0.5 のはずですが %s でした" % d.z[10])

@test("ドーナツが描ける")
def _():
    f = Framebuffer(64, 48)
    render(f, 0.3)
    n = sum(1 for y in range(48) for x in range(64) if f.get(x, y))
    ok(400 < n < 1800, "色のついた点が %d 個でした（400〜1800 のはず）" % n)
    eq(f.get(32, 24), 0, "ドーナツの穴の色")
@@hint
`draw` のzは `a[2] * wa + b[2] * wb + c[2] * wc` です。法線も、x・y・zの成分ごとに同じように混ぜます。
@@hint
奥行きの検査は、シェーダを呼ぶ**前**に行います。見えない点の色を計算しなくて済むからです。本物のGPUでも同じ工夫をしていて、Early-Zと呼びます。
@@hint
`lambert` は `k = 0.15 + 0.85 * max(0, dot(normalize(normal), light))` を計算し、赤・緑・青に掛けて `int` にします。
@@quiz
半透明のガラスを、Zバッファだけで正しく描けないのはなぜですか？
- [x] ガラスを先に描くと、奥の物体が「奥だから」と捨てられ、透けて見えなくなるから
- [ ] ガラスには法線がないから
- [ ] 半透明の色は、整数で表せないから
> だから多くのゲームでは、不透明なものを全部描いてから、半透明のものを奥から順に描きます。
