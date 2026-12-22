@@goal 電圧で動くスイッチを4個組み合わせて、すべての回路の素になるNANDを作ります。
@@body
真空管の時代が終わり、ラジオがトランジスタで作られるようになったころ、日本ではトランジスタの数を「石」で数えました。6個使ったラジオは「6石ラジオ」です。いまのスマートフォンには、100億個を超える石を載せたチップもあります。

このコースでは1石から始めて、自分で書いたCPU、GPU、OSが動くところまで進みます。各レッスンで書いたコードは部品として保存され、**次のレッスンがその部品を使います**。最後に起動するコンピュータは、あなたのコードでできています。

## トランジスタは、電圧で動くスイッチ

いまのチップで使われているのは、MOSFET（モスフェット）というトランジスタです。端子は3つあります。ゲートにかけた電圧で、残りの2端子（ソースとドレイン）の間に電気が流れるかどうかが決まります。指で押す代わりに、電圧で押すスイッチだと考えてください。

種類は2つあり、動きが逆です。

| 種類 | ゲートが1（高い電圧） | ゲートが0（低い電圧） |
|---|---|---|
| nMOS | つながる | 切れる |
| pMOS | 切れる | つながる |

大事なのは、**スイッチの出力で、別のスイッチを押せる**ことです。指で押すスイッチではこれができません。電圧で動くスイッチだから、何段でもつないで、複雑な判断をする回路が作れます。

## 4石でNANDを作る

出力を電源（1）につなぐ道と、グラウンド（0）につなぐ道を用意します。

- 上側には**pMOSを2個並列**に置き、どちらか片方でもつながれば、出力は電源につながって1になる
- 下側には**nMOSを2個直列**に置き、両方がつながったときだけ、出力はグラウンドにつながって0になる

下の図で、入力AとBを押して切り替えてみてください。

{{w:cmos}}

出力が0になるのは、AとBが両方1のときだけです。ANDの反対なので、NOT ANDを縮めてNAND（ナンド）と呼びます。

| A | B | NAND |
|---|---|---|
| 0 | 0 | 1 |
| 0 | 1 | 1 |
| 1 | 0 | 1 |
| 1 | 1 | 0 |

## 上と下は、必ず片方だけがつながる

どの入力でも、上の道と下の道のうち、ちょうど1つだけがつながっています。これがCMOS（シーモス）という方式の核心です。

- 両方つながると、電源とグラウンドが直結してしまう（ショート）
- 両方切れると、出力がどこにもつながらず、値が決まらない

片方だけがつながる設計なら、値が変わらない間は電源からグラウンドへ電流がほとんど流れません。何十億個も並べても溶けずに済むのは、この性質のおかげです。電力を使うのは、おもに値が切り替わる瞬間です。クロックを速くすると熱くなるのは、切り替わる回数が増えるからです。
@@deep なぜANDではなくNANDなのか
nMOSは出力を0に引くのが得意で、1に引き上げるのは苦手です。pMOSはその逆です。そのため、CMOSで素直に作れるゲートは、必ず出力が反転した形（NOT、NAND、NOR）になります。ANDが欲しいときは、NANDの後ろにNOTを付けて6石で作ります。

NORも同じ4石で作れますが、直列になるのがpMOS側です。pMOSは同じ大きさのnMOSより電流を流しにくいので、直列にすると遅くなります。このためチップの中では、NORよりNANDのほうが好まれます。フラッシュメモリの「NAND型」という名前も、セルのつなぎ方がこの直列の形に似ていることから来ています。
@@task
`nand.py` を完成させてください。スイッチ1個の動き `nmos` と `pmos`、それを2個使った `inverter`（NOT）は書いてあります。

1. `nand(a, b)`: 上はpMOSの並列、下はnMOSの直列
2. `nor(a, b)`: 上はpMOSの直列、下はnMOSの並列

どちらも `output(up, down)` に「上がつながっているか」「下がつながっているか」を渡して、出力を求めてください。ショートや未接続になる組み方をすると、`output` がエラーを出します。

Pythonでは、並列は `or`、直列は `and` で表せます。
@@starter
# 石（トランジスタ）1個のふるまい。True なら、つながっている。
def nmos(gate):
    return gate == 1

def pmos(gate):
    return gate == 0

def output(up, down):
    """up: 電源につながっているか / down: グラウンドにつながっているか"""
    if up and down:
        raise ValueError("ショート! 電源とグラウンドが直結しました")
    if not up and not down:
        raise ValueError("出力がどこにもつながっていません")
    return 1 if up else 0

# 2石で作る NOT（インバータ）
def inverter(a):
    return output(up=pmos(a), down=nmos(a))

# 4石で作る NAND
def nand(a, b):
    up = False     # TODO: pMOS を2個、並列に
    down = False   # TODO: nMOS を2個、直列に
    return output(up, down)

# 4石で作る NOR
def nor(a, b):
    up = False     # TODO
    down = False   # TODO
    return output(up, down)

if __name__ == "__main__":
    print("A B  NAND NOR")
    for a in (0, 1):
        for b in (0, 1):
            print(a, b, "  ", nand(a, b), "  ", nor(a, b))
@@solution
# 石（トランジスタ）1個のふるまい。True なら、つながっている。
def nmos(gate):
    return gate == 1

def pmos(gate):
    return gate == 0

def output(up, down):
    """up: 電源につながっているか / down: グラウンドにつながっているか"""
    if up and down:
        raise ValueError("ショート! 電源とグラウンドが直結しました")
    if not up and not down:
        raise ValueError("出力がどこにもつながっていません")
    return 1 if up else 0

# 2石で作る NOT（インバータ）
def inverter(a):
    return output(up=pmos(a), down=nmos(a))

# 4石で作る NAND
def nand(a, b):
    up = pmos(a) or pmos(b)
    down = nmos(a) and nmos(b)
    return output(up, down)

# 4石で作る NOR
def nor(a, b):
    up = pmos(a) and pmos(b)
    down = nmos(a) or nmos(b)
    return output(up, down)

if __name__ == "__main__":
    print("A B  NAND NOR")
    for a in (0, 1):
        for b in (0, 1):
            print(a, b, "  ", nand(a, b), "  ", nor(a, b))
@@tests
from nand import *

@test("NANDの真理値表")
def _():
    for a, b, y in ((0, 0, 1), (0, 1, 1), (1, 0, 1), (1, 1, 0)):
        eq(nand(a, b), y, "nand(%d, %d)" % (a, b))

@test("NORの真理値表")
def _():
    for a, b, y in ((0, 0, 1), (0, 1, 0), (1, 0, 0), (1, 1, 0)):
        eq(nor(a, b), y, "nor(%d, %d)" % (a, b))

@test("スイッチから組み立てている")
def _():
    import nand as m
    used = []
    keep = m.nmos, m.pmos
    m.nmos = lambda g: (used.append("n"), keep[0](g))[1]
    m.pmos = lambda g: (used.append("p"), keep[1](g))[1]
    try:
        m.nand(1, 1)
        m.nor(0, 0)
    finally:
        m.nmos, m.pmos = keep
    ok(used.count("n") >= 3 and used.count("p") >= 3, "nmos と pmos を使って up と down を決めてください")
@@hint
NANDの上側は並列です。「AのpMOSがつながる、**または**、BのpMOSがつながる」をPythonで書くと `pmos(a) or pmos(b)` です。
@@hint
下側は直列なので `nmos(a) and nmos(b)` です。NORは、上と下で `and` と `or` がちょうど入れ替わります。
@@quiz
CMOSのNANDで、入力がA=1、B=0のとき、出力はどこにつながっていますか？
- [x] Bが押すpMOSを通って電源につながる
- [ ] Aが押すnMOSを通ってグラウンドにつながる
- [ ] どこにもつながらない
> BはゲートがB=0なので、Bが押すpMOSがつながります。下側は直列なので、Aだけがつながっても道は通りません。出力は1です。
