@@goal 空間の中の点を、回して、動かして、画面の座標に写します。頂点シェーダの中身です。
@@body
3Dの物体は、頂点の座標の表として持っています。それを画面に出すには、次の順に座標を変えていきます。

{{w:mvp}}

| 段階 | すること |
|---|---|
| モデル変換 | 物体を回転させ、置きたい場所へ動かす |
| ビュー変換 | カメラから見た座標に直す |
| 投影変換 | 遠くのものを小さくする |
| ビューポート変換 | 画面の点の番号に直す |

## 1つの行列で済ませる

回転は、3×3の行列の掛け算で書けます。ところが、平行移動（ずらす）は足し算なので、3×3の行列では書けません。そこで座標を1つ増やし、`(x, y, z, 1)` と4つの数で表します。すると4×4の行列で、回転も移動も書けます。

```
| 1 0 0 tx |   | x |   | x + tx |
| 0 1 0 ty | × | y | = | y + ty |
| 0 0 1 tz |   | z |   | z + tz |
| 0 0 0 1  |   | 1 |   |   1    |
```

どれほど多くの変換を重ねても、行列を先に掛け合わせておけば、**1つの4×4行列**になります。頂点が100万個あっても、1頂点につき掛け算16回です。GPUの回路は、この計算のために作られました。

掛ける順番には注意が必要です。`移動 × 回転 × 点` は、右から順に効きます。先に回して、それから動かします。逆にすると、原点のまわりを大きく公転してしまいます。

## 遠くを小さくする

カメラが原点にあり、+zの方向を見ているとします。距離dのところに置いたスクリーンに写る位置は、三角形の相似から決まります。

```
写る x = x * d / z        遠い（z が大きい）ほど、中心に寄る
```

割り算は行列では書けません。そこで、行列では4つめの成分wにzを入れておき、最後にx、y、zをwで割ります。これが透視除算（パースペクティブ・ディバイド）です。

このコースでは、x、yは画面の内側で−1〜1になる約束にします。画面の点に直すときは、縦の向きをひっくり返します。3Dの世界では上がプラス、画面では下がプラスだからです。
@@deep カメラを動かす、とは
「カメラを右に1動かす」のと、「世界全体を左に1動かす」のは、写る絵が同じです。GPUにカメラという部品はありません。カメラの位置と向きの**逆変換**を、世界全体に掛けているだけです。

回転行列の逆行列は、行と列を入れ替えた転置行列です。計算し直す必要がないので、カメラの向きの逆変換は、ほとんど手間なしで作れます。
@@task
`transform.py` を完成させてください。行列は、行のリストのリストです。

1. `mat_vec(m, v)`: 4×4行列 × 4要素のベクトル
2. `mat_mul(a, b)`: 4×4どうしの掛け算
3. `rotate_y(t)`: y軸のまわりに角度t回す。xとzが混ざる。`rotate_x` は書いてあります
   `x' = x·cos t + z·sin t`、`z' = −x·sin t + z·cos t`
4. `to_screen(p, w, h)`: 投影後の `[x, y, z, w]` をwで割り、画面の `(x, y, 奥行き)` に直す

「実行」で、立方体が回ります。
@@code
import math
from fb import Framebuffer

def mat_vec(m, v):
<<<
    return list(v)  # TODO
===
    return [sum(row[k] * v[k] for k in range(4)) for row in m]
>>>

def mat_mul(a, b):
<<<
    return a  # TODO: 答えの i 行 j 列 = a の i 行目 と b の j 列目 の内積
===
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
>>>

def translate(x, y, z):
    return [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]]

def rotate_x(t):
    c, s = math.cos(t), math.sin(t)
    return [[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]]

def rotate_y(t):
<<<
    return translate(0, 0, 0)  # TODO
===
    c, s = math.cos(t), math.sin(t)
    return [[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]]
>>>

def perspective(d, aspect, near=0.1, far=100.0):
    """d が大きいほど望遠。z は near で 0、far で 1 になる。w には元の z が入る"""
    k = far / (far - near)
    return [[d / aspect, 0, 0, 0], [0, d, 0, 0], [0, 0, k, -near * k], [0, 0, 1, 0]]

def to_screen(p, w, h):
    """(画面の x, 画面の y, 奥行き)。-1〜1 を 0〜w-1, 0〜h-1 に"""
<<<
    return 0, 0, 0  # TODO: まず p[3] で割る。y は上下をひっくり返す
===
    x, y, z = p[0] / p[3], p[1] / p[3], p[2] / p[3]
    return int((x + 1) * 0.5 * (w - 1) + 0.5), int((1 - y) * 0.5 * (h - 1) + 0.5), z
>>>

CUBE = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
EDGES = [(i, j) for i in range(8) for j in range(i) if sum(a != b for a, b in zip(CUBE[i], CUBE[j])) == 1]

def draw_cube(fb, angle):
    model = mat_mul(translate(0, 0, 4.2), mat_mul(rotate_x(0.5), rotate_y(angle)))
    mvp = mat_mul(perspective(2.0, fb.w / fb.h), model)
    pts = [to_screen(mat_vec(mvp, [x, y, z, 1]), fb.w, fb.h) for x, y, z in CUBE]
    fb.clear(0x002430)
    for i, j in EDGES:
        fb.line(pts[i][0], pts[i][1], pts[j][0], pts[j][1], 0xffd060)

if __name__ == "__main__":
    fb = Framebuffer()
    for f in range(30):
        draw_cube(fb, f / 30 * math.pi / 2)
        fb.show()
    print("頂点 %d 個、辺 %d 本、30枚" % (len(CUBE), len(EDGES)))
@@tests
from transform import *

def near(got, want, label):
    ok(len(got) == len(want) and all(abs(a - b) < 1e-4 for a, b in zip(got, want)),
       "%s は %s のはずですが %s になりました" % (label, [round(x, 3) for x in want], [round(x, 3) for x in got]))

ID = translate(0, 0, 0)

@test("行列とベクトルの掛け算")
def _():
    near(mat_vec(translate(1, 2, 3), [10, 20, 30, 1]), [11, 22, 33, 1], "(10,20,30) を (1,2,3) だけ移動")
    near(mat_vec([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]], [1, 0, 2, 1]), [11, 27, 43, 59], "一般の行列")

@test("行列どうしの掛け算と順番")
def _():
    a = [[1, 2, 0, 0], [0, 1, 0, 3], [0, 0, 2, 0], [0, 0, 0, 1]]
    b = [[0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 5], [0, 0, 0, 1]]
    m = mat_mul(a, b)
    for i, want in enumerate([[2, 1, 0, 0], [1, 0, 0, 3], [0, 0, 2, 10], [0, 0, 0, 1]]):
        near(m[i], want, "a × b の %d 行目" % (i + 1))

@test("y軸のまわりの回転")
def _():
    near(mat_vec(rotate_y(math.pi / 2), [1, 5, 0, 1]), [0, 5, -1, 1], "(1,5,0) を90度")
    near(mat_vec(rotate_y(math.pi / 2), [0, 0, 1, 1]), [1, 0, 0, 1], "(0,0,1) を90度")
    m = mat_mul(rotate_y(0.7), rotate_y(-0.7))
    for i in range(4):
        near(m[i], ID[i], "0.7回して戻した行列の %d 行目" % (i + 1))

@test("先に回してから動かす")
def _():
    m = mat_mul(translate(0, 0, 5), rotate_y(math.pi / 2))
    near(mat_vec(m, [1, 0, 0, 1]), [0, 0, 4, 1], "回転してから z に 5 移動")

@test("画面の座標に直す")
def _():
    eq(to_screen([0, 0, 0, 1], 101, 51)[:2], (50, 25), "中心")
    eq(to_screen([-1, 1, 0, 1], 101, 51)[:2], (0, 0), "左上")
    eq(to_screen([2, -2, 1, 2], 101, 51)[:2], (100, 50), "w=2 のときの右下")
    near([to_screen([0, 0, 1, 2], 101, 51)[2]], [0.5], "奥行き")

@test("遠いほど中心に寄る")
def _():
    p = perspective(2.0, 1.0)
    a = to_screen(mat_vec(p, [1, 0, 4, 1]), 201, 201)[0]
    b = to_screen(mat_vec(p, [1, 0, 8, 1]), 201, 201)[0]
    eq((a, b), (150, 125), "z=4 と z=8 の点の画面での x")
@@hint
`mat_vec` は `[sum(row[k] * v[k] for k in range(4)) for row in m]` です。`mat_mul` は、同じ考えで `b` の列を1本ずつ取り出します（`b[k][j]`）。
@@hint
`rotate_y` の行列は、1行目が `[c, 0, s, 0]`、3行目が `[-s, 0, c, 0]` です。yの行は変わりません。
@@hint
画面のxは `(x + 1) * 0.5 * (w - 1)`、yは `(1 - y) * 0.5 * (h - 1)` で、`+ 0.5` してから `int` にすると四捨五入になります。
@@quiz
点が100万個ある物体を、回転・移動・カメラ・投影の4つの行列で変換します。いちばん計算が少ないのはどれですか？
- [ ] 点ごとに、4つの行列を順に掛ける
- [x] 先に4つの行列を1つに掛け合わせてから、点ごとに1回掛ける
- [ ] どちらも同じ
> 行列どうしの掛け算は最初の3回だけで、点ごとの計算は4分の1になります。`(A × B) × v = A × (B × v)` が成り立つおかげです。
