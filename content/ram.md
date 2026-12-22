@@goal 番地を指定して読み書きするRAMと、CPUの手元に置くレジスタファイルを作ります。
@@body
レジスタを何万個も並べても、「どれを読むか」を選べなければ使えません。**番地（アドレス）** で1つを選ぶ仕組みを加えると、メモリになります。

## アドレスデコーダ

nビットの番地を受け取り、2のn乗本の線のうち1本だけを1にする回路がデコーダです。番地の各ビットについて「0のとき反応する線」と「1のとき反応する線」を用意し、ANDで組み合わせます。

{{w:decoder}}

選ばれた線につながったレジスタだけが、書き込みを受け付けます。読むときは、MUXを木のように並べて1つを選びます。どの番地でも同じ時間で読めるので、Random Access Memory（好きな場所を読めるメモリ）と呼びます。

## 番地はバイト単位

いまのほとんどのコンピュータでは、番地は**8ビット（1バイト）ごと**に付きます。32ビットの整数（ワード）は、4つの番地を占めます。

並べ方には2通りあります。`0x12345678` を100番地に置くとき、次のようになります。

| 番地 | 100 | 101 | 102 | 103 |
|---|---|---|---|---|
| リトルエンディアン | 78 | 56 | 34 | 12 |
| ビッグエンディアン | 12 | 34 | 56 | 78 |

RISC-V、x86、いまのスマートフォンのARMは、下の桁を若い番地に置くリトルエンディアンで動いています。ネットワークの通信（IPなど）はビッグエンディアンなので、通信プログラムには並べ替えの処理が必ず出てきます。

## 番地の境界（アラインメント）

ワードは4の倍数の番地に、2バイトの値は2の倍数の番地に置く約束です。回路は4バイトずつまとめて読むので、境界をまたぐと2回読まなければなりません。このコースのCPUは、境界をまたぐアクセスをエラーにします。

## レジスタファイル

CPUの中には、とても小さくて速いメモリがあります。RISC-Vでは32本の32ビットレジスタです。足し算 `c = a + b` を1クロックで済ませるために、**2本を同時に読み、1本に書ける**ように作られています。

RISC-Vのレジスタには、1つ変わった約束があります。**x0は、いつ読んでも0**です。書き込んでも捨てられます。0は、値の初期化、比較、コピーなどでとてもよく使うので、専用のレジスタにすると命令の種類を減らせます。
@@deep 番地の幅が決めるもの
番地が32ビットなら、指せるのは2の32乗、つまり4GiBまでです。パソコンのメモリが4GBを超えはじめた2000年代に、CPUは64ビットへ移りました。いまの64ビットCPUの多くは、番地の64ビットをすべては使わず、48ビットや57ビットの範囲だけを使います。256TiBあれば当面は足り、使わない桁の回路を省けるからです。
@@task
`ram.py` を完成させてください。

1. `decoder(addr_bits)`: 番地のビット列（下の桁から）を受け取り、長さ `2**n` のリストを返す。1つだけが1。ゲートで作る
2. `RAM`: `size` バイトのメモリ。`base` 番地から始まる
   - `load(addr, size)`: size は1、2、4バイト。リトルエンディアンで読み、0以上の整数を返す
   - `store(addr, size, value)`: 下位 size バイトを書く
   - 範囲外は `BusError`、境界違反も `BusError`
3. `RegisterFile`: `read(i)` と `write(i, value)`。x0は常に0
@@code
from gates import NOT, AND, OR, XOR, MUX

class BusError(Exception):
    pass

def decoder(addr_bits):
    """[1, 0] (= 1番地) -> [0, 1, 0, 0]"""
    lines = [1]
<<<
    # TODO: 番地を1ビット見るごとに、線の数が2倍になる
===
    for bit in addr_bits:
        off = [AND(x, NOT(bit)) for x in lines]
        on = [AND(x, bit) for x in lines]
        lines = off + on
>>>
    return lines

class RAM:
    def __init__(self, size, base=0):
        self.base = base
        self.size = size
        self.data = bytearray(size)

    def _check(self, addr, size):
        """メモリの中の位置を返す。使えない番地なら BusError"""
<<<
        return addr - self.base  # TODO: 境界違反と範囲外を調べる
===
        if addr % size:
            raise BusError("0x%x は %d の倍数ではありません" % (addr, size))
        i = addr - self.base
        if i < 0 or i + size > self.size:
            raise BusError("0x%x にはメモリがありません" % addr)
        return i
>>>

    def load(self, addr, size):
        i = self._check(addr, size)
<<<
        return self.data[i]  # TODO: size バイトを、下の桁から組み立てる
===
        return int.from_bytes(self.data[i:i + size], "little")
>>>

    def store(self, addr, size, value):
        i = self._check(addr, size)
<<<
        self.data[i] = value & 255  # TODO: size バイトぶん
===
        for k in range(size):
            self.data[i + k] = (value >> (8 * k)) & 255
>>>

class RegisterFile:
    def __init__(self):
        self.x = [0] * 32

    def read(self, i):
        return self.x[i]

    def write(self, i, value):
<<<
        self.x[i] = value  # TODO: x0 は 0 のまま。値は32ビットに
===
        if i != 0:
            self.x[i] = value & 0xffffffff
>>>

if __name__ == "__main__":
    print("2番地を選ぶ:", decoder([0, 1]))
    m = RAM(1024, base=0x80000000)
    m.store(0x80000010, 4, 0x12345678)
    print("1バイトずつ:", ["%02x" % m.load(0x80000010 + i, 1) for i in range(4)])
    print("2バイトで:   %04x" % m.load(0x80000012, 2))
@@tests
from ram import *

@test("デコーダが1本だけを選ぶ")
def _():
    for n in range(8):
        eq(decoder([(n >> i) & 1 for i in range(3)]), [1 if k == n else 0 for k in range(8)], "%d番地のデコーダ" % n)

@test("ワードの読み書き")
def _():
    m = RAM(64, base=0x100)
    m.store(0x104, 4, 0xdeadbeef)
    eqx(m.load(0x104, 4), 0xdeadbeef, "0x104 のワード")
    eq(m.load(0x100, 4), 0, "隣のワード")

@test("リトルエンディアン")
def _():
    m = RAM(16)
    m.store(0, 4, 0x12345678)
    eq([m.load(i, 1) for i in range(4)], [0x78, 0x56, 0x34, 0x12], "0x12345678 の1バイトずつ")
    eqx(m.load(2, 2), 0x1234, "2番地の2バイト")
    m.store(1, 1, 0xff)
    eqx(m.load(0, 4), 0x1234ff78, "1番地だけ 0xff に書き換えたあと")
    m.store(2, 2, 0xabcd9999)
    eqx(m.load(0, 4), 0x9999ff78, "2バイトの書き込みは下位だけ使う")

@test("使えない番地はエラーになる")
def _():
    m = RAM(16, base=0x100)
    raises(BusError, lambda: m.load(0x10, 4), "範囲より前の番地")
    raises(BusError, lambda: m.load(0x110, 1), "範囲より後ろの番地")
    raises(BusError, lambda: m.load(0x102, 4), "4の倍数でない番地のワード読み出し")
    raises(BusError, lambda: m.store(0x101, 2, 0), "奇数番地への2バイト書き込み")

@test("レジスタファイルとx0")
def _():
    r = RegisterFile()
    r.write(5, 123)
    r.write(0, 999)
    r.write(6, -1)
    eq(r.read(5), 123, "x5")
    eq(r.read(0), 0, "x0")
    eqx(r.read(6), 0xffffffff, "-1 を書いた x6")
@@hint
デコーダは `lines = [1]` から始め、1ビットごとに「そのビットが0のとき生き残る線」と「1のとき生き残る線」を作って、`lines = off + on` とつなぎます。
@@hint
読み出しは `int.from_bytes(self.data[i:i+size], "little")` が使えます。書き込みは、`(value >> (8*k)) & 255` を k 番目のバイトに入れます。
@@quiz
x0が常に0だと、コピー命令を別に作らなくて済みます。`mv a0, a1` は、実際にはどの命令に変換されるでしょうか？
- [ ] `sub a0, a1, a1`
- [x] `addi a0, a1, 0`
- [ ] `and a0, a1, x0`
> 0を足す命令で、コピーになります。同じように、何もしない命令 `nop` は `addi x0, x0, 0` です。
