@@goal メモリの1点が画面の1点になる仕組みを作り、線を引きます。
@@body
画面に映っているものは、すべてメモリの中の数です。その領域を**フレームバッファ**と呼びます。ディスプレイの回路は、1秒に60回から数百回、この領域を先頭から順に読み出して、光に変え続けています。絵を描くとは、ここに数を書き込むことです。

## 点の番地

幅 `w` の画面で、横x、縦yの点は、次の場所にあります。

```
番号 = y * w + x          1点が3バイトなら、番地 = 番号 * 3
```

原点は**左上**で、yは下に向かって増えます。ブラウン管が左上から右へ、上から下へと走査していたころの名残です。

{{w:pixels}}

色は、赤・緑・青の強さを0〜255で並べます。24ビットを16進数6桁で書くと、`0xFF8000` のように、2桁ずつ赤、緑、青と読めます。このコースの色は、すべてこの形の整数です。

128×96で36KB。4K画面を1点4バイトで持つと約33MBで、これを毎秒60回書き換えると、毎秒2GBのデータが流れます。GPUに専用の速いメモリが付いているのは、このためです。

## はみ出しは、呼ばれた側で防ぐ

画面の外の点に書こうとすると、隣の行に回り込んだり、別のデータを壊したりします。点を打つ関数で座標を確かめ、外なら何もしないようにしておけば、線や三角形が画面からはみ出しても安全です。これをクリッピングと呼びます。

## 整数だけで線を引く

2点を結ぶ直線は、点の並びで近似します。素直に傾きを計算すると、割り算と小数が必要です。1962年にIBMのジャック・ブレゼンハムが考えた方法は、**整数の足し算と比較だけ**で済みます。

考え方は、「理想の直線からのずれ」を持ち歩くことです。1歩進むたびにずれを足し、半分を超えたら、もう一方の軸にも1歩進んでずれを戻します。

```
err = dx - dy          （dx = |x1-x0|, dy = |y1-y0|）
繰り返し:
    点を打つ
    終点なら終わり
    e2 = 2 * err
    e2 > -dy なら  err -= dy, x を1歩進める
    e2 <  dx なら  err += dx, y を1歩進める
```

この形なら、どの向きの線も、場合分けなしに描けます。
@@deep なぜ画面がちらつかないのか
描いている途中のフレームバッファがそのまま映ると、上半分が新しく下半分が古い、という絵が見えてしまいます。ふつうは2枚用意して、裏の1枚に描き、描き終えたら入れ替えます。ダブルバッファリングです。入れ替えを画面の書き換えの切れ目に合わせるのが、ゲームの設定にある「垂直同期（VSync）」です。
@@task
`fb.py` の `Framebuffer` を完成させてください。

- `pset(x, y, color)`: 点を打つ。画面の外なら何もしない
- `get(x, y)`: その点の色を整数で返す
- `clear(color)`: 全体を1色で塗る。`bytes([r, g, b]) * 点の数` を使うと速い
- `line(x0, y0, x1, y1, color)`: 両端を含む線

`show()` を呼ぶと、右の画面に表示されます。
@@code
from screen import show

class Framebuffer:
    def __init__(self, w=128, h=96):
        self.w, self.h = w, h
        self.buf = bytearray(w * h * 3)

    def pset(self, x, y, color):
<<<
        pass  # TODO: 範囲を確かめてから、赤・緑・青の3バイトを書く
===
        if 0 <= x < self.w and 0 <= y < self.h:
            i = (y * self.w + x) * 3
            b = self.buf
            b[i] = (color >> 16) & 255
            b[i + 1] = (color >> 8) & 255
            b[i + 2] = color & 255
>>>

    def get(self, x, y):
<<<
        return 0  # TODO
===
        i = (y * self.w + x) * 3
        b = self.buf
        return b[i] << 16 | b[i + 1] << 8 | b[i + 2]
>>>

    def clear(self, color=0):
<<<
        pass  # TODO
===
        self.buf[:] = bytes([(color >> 16) & 255, (color >> 8) & 255, color & 255]) * (self.w * self.h)
>>>

    def line(self, x0, y0, x1, y1, color):
        dx, dy = abs(x1 - x0), abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx - dy
<<<
        # TODO: 上の手順のとおりに
===
        while True:
            self.pset(x0, y0, color)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x0 += sx
            if e2 < dx:
                err += dx
                y0 += sy
>>>

    def show(self):
        show(self.w, self.h, self.buf)

if __name__ == "__main__":
    fb = Framebuffer()
    fb.clear(0x003848)
    for i in range(0, 96, 6):                  # 線だけで曲線が浮かび上がる
        fb.line(0, i, i * 128 // 96, 95, 0xffd060)
        fb.line(127, 95 - i, 127 - i * 128 // 96, 0, 0x60e0ff)
    fb.show()
    print("左上の色: %06x" % fb.get(0, 0))
@@tests
from fb import *

def lit(fb):
    return sorted((x, y) for y in range(fb.h) for x in range(fb.w) if fb.get(x, y))

@test("点を打って読む")
def _():
    f = Framebuffer(8, 4)
    f.pset(3, 2, 0x123456)
    eqx(f.get(3, 2), 0x123456, "get(3, 2)")
    eq(list(f.buf[(2 * 8 + 3) * 3:(2 * 8 + 4) * 3]), [0x12, 0x34, 0x56], "メモリの中身")
    eq(lit(f), [(3, 2)], "色のついた点")

@test("画面の外は無視する")
def _():
    f = Framebuffer(8, 4)
    for x, y in ((-1, 0), (8, 0), (0, -1), (0, 4), (100, 100)):
        f.pset(x, y, 0xffffff)
    eq(lit(f), [], "外に打ったあと色のついた点")

@test("塗りつぶし")
def _():
    f = Framebuffer(8, 4)
    f.clear(0x0a0b0c)
    ok(all(f.get(x, y) == 0x0a0b0c for x in range(8) for y in range(4)), "全部の点が同じ色になっていません")
    eq(len(f.buf), 96, "バッファの大きさ")

@test("水平、垂直、斜めの線")
def _():
    for a, want in (((1, 1, 5, 1), [(x, 1) for x in range(1, 6)]), ((2, 6, 2, 3), [(2, y) for y in range(3, 7)]), ((0, 0, 4, 4), [(i, i) for i in range(5)]), ((3, 3, 3, 3), [(3, 3)])):
        f = Framebuffer(8, 8)
        f.line(*(a + (0xffffff,)))
        eq(lit(f), sorted(want), "line%s の点" % (a,))

@test("緩い傾きと急な傾き")
def _():
    f = Framebuffer(16, 16)
    f.line(0, 0, 10, 4, 1)
    p = lit(f)
    eq(len(p), 11, "(0,0)-(10,4) の点の数")
    ok(all(abs(y - x * 0.4) <= 0.5 for x, y in p), "理想の直線から0.5より離れた点があります")
    f = Framebuffer(16, 16)
    f.line(9, 14, 5, 1, 1)
    p = lit(f)
    eq(len(p), 14, "(9,14)-(5,1) の点の数")
    ok((9, 14) in p and (5, 1) in p, "両端の点が打たれていません")
@@hint
1点の位置は `i = (y * self.w + x) * 3` です。赤は `(color >> 16) & 255`、緑は `(color >> 8) & 255`、青は `color & 255`。
@@hint
`line` は `while True:` の中で、点を打ち、`if x0 == x1 and y0 == y1: break` で抜けます。`e2 = 2 * err` を先に計算してから、2つの `if` の両方で同じ `e2` を使ってください。
@@quiz
幅128の画面で、うっかり `pset(128, 0, 色)` を範囲の確認なしに実行すると、どこに点が出ますか？
- [ ] 画面の外なので、どこにも出ない
- [x] 1行下の左端、(0, 1)
- [ ] 右端の点 (127, 0)
> 番号は 0×128 + 128 = 128 で、これは (0, 1) と同じ場所です。メモリには「行の終わり」がありません。
