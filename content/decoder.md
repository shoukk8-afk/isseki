@@goal 32個の0と1を読み解き、「どの演算を、どのレジスタで行うか」を取り出します。
@@body
CPUがメモリから取り出す命令は、ただの32ビットの数です。どこに何が書いてあるかを読み解く回路が、命令デコーダです。

## 6つの書式

RISC-Vの命令は、使う項目に合わせて6種類の書式に分かれています。

{{w:formats}}

色の付いた場所を見比べると、設計の意図が見えます。**rs1、rs2、rdは、どの書式でも同じ位置**にあります。おかげで、命令の種類が判明するより前に、レジスタを読み始められます。一見ばらばらな即値のビット配置も、線の交差を減らすための工夫です。

どの書式かは、いちばん下の7ビット、opcodeで決まります。

| opcode | 書式 | 命令 |
|---|---|---|
| 0x33 | R | add、sub、mul など（レジスタどうし） |
| 0x13 | I | addi、andi、slli など |
| 0x03 | I | lb、lh、lw、lbu、lhu |
| 0x67 | I | jalr |
| 0x73 | I | ecall、csrrw、mret など |
| 0x23 | S | sb、sh、sw |
| 0x63 | B | beq、bne、blt など |
| 0x37、0x17 | U | lui、auipc |
| 0x6F | J | jal |

## ビットを切り出す

`x` の `hi` 桁目から `lo` 桁目までは、右にずらしてから、必要な幅だけ残せば取り出せます。

```python
def bits(x, hi, lo):
    return (x >> lo) & ((1 << (hi - lo + 1)) - 1)
```

## 即値を組み立てる

即値（immediate）は、命令に埋め込まれた定数です。書式ごとに、ビットの置き場所が違います。

| 書式 | 即値の組み立て（上の桁から） | 幅 |
|---|---|---|
| I | 命令の31〜20 | 12 |
| S | 31〜25、11〜7 | 12 |
| B | 31、7、30〜25、11〜8、最後に0 | 13 |
| U | 31〜12、続けて0を12個 | 32 |
| J | 31、19〜12、20、30〜21、最後に0 | 21 |

BとJの最後の0は、命令に書かれていません。飛び先は必ず偶数番地なので、書かずに済ませて、届く距離を2倍にしています。

どの書式でも、**即値の最上位ビットは必ず命令の31ビット目**です。符号拡張の回路がここだけを見ればよいので、速くなります。
@@deep 16ビットの圧縮命令
飛び先の最下位ビットが必ず0なのに、「4の倍数」ではなく「偶数」としか決めていないのは、C拡張（圧縮命令）のためです。よく使う命令を16ビットで表せる拡張で、プログラムの大きさをおよそ25〜30%減らせます。命令が2バイト単位で並ぶので、飛び先も2の倍数になります。

16ビット命令と32ビット命令は、いちばん下の2ビットで見分けます。32ビット命令はここが必ず `11` です。上のopcodeの表で、どれも下2ビットが11になっていることを確かめてみてください。
@@task
`decoder.py` の `decode(word)` を完成させてください。結果は `Inst` オブジェクトに入れます。

- `op` `rd` `f3` `rs1` `rs2` `f7`: 切り出したままの値
- `fmt`: `"R"` `"I"` `"S"` `"B"` `"U"` `"J"` のどれか
- `imm`: 符号拡張した即値（**Pythonの負の数にもなる整数**）。R形式は0

`signed.py` で作った `to_signed` が使えます。
@@code
from signed import to_signed

FORMATS = {
    0x33: "R", 0x13: "I", 0x03: "I", 0x67: "I", 0x73: "I", 0x0f: "I",
    0x23: "S", 0x63: "B", 0x37: "U", 0x17: "U", 0x6f: "J",
}

class DecodeError(Exception):
    pass

class Inst:
    def __repr__(self):
        return "Inst(fmt=%s op=0x%02x rd=%d f3=%d rs1=%d rs2=%d f7=0x%02x imm=%d)" % (
            self.fmt, self.op, self.rd, self.f3, self.rs1, self.rs2, self.f7, self.imm)

def bits(x, hi, lo):
    """x の hi 桁目から lo 桁目まで（両端を含む）"""
    return (x >> lo) & ((1 << (hi - lo + 1)) - 1)

def immediate(w, fmt):
    if fmt == "I":
        return to_signed(bits(w, 31, 20), 12)
<<<
    # TODO: S, B, U, J
===
    if fmt == "S":
        return to_signed(bits(w, 31, 25) << 5 | bits(w, 11, 7), 12)
    if fmt == "B":
        return to_signed(bits(w, 31, 31) << 12 | bits(w, 7, 7) << 11 | bits(w, 30, 25) << 5 | bits(w, 11, 8) << 1, 13)
    if fmt == "U":
        return to_signed(bits(w, 31, 12) << 12, 32)
    if fmt == "J":
        return to_signed(bits(w, 31, 31) << 20 | bits(w, 19, 12) << 12 | bits(w, 20, 20) << 11 | bits(w, 30, 21) << 1, 21)
>>>
    return 0

def decode(w):
    d = Inst()
    d.op = bits(w, 6, 0)
    if d.op not in FORMATS:
        raise DecodeError("知らない命令です: 0x%08x" % w)
<<<
    d.fmt = "?"       # TODO
    d.rd = d.f3 = d.rs1 = d.rs2 = d.f7 = 0   # TODO: 図の位置から切り出す
    d.imm = 0         # TODO
===
    d.fmt = FORMATS[d.op]
    d.rd = bits(w, 11, 7)
    d.f3 = bits(w, 14, 12)
    d.rs1 = bits(w, 19, 15)
    d.rs2 = bits(w, 24, 20)
    d.f7 = bits(w, 31, 25)
    d.imm = immediate(w, d.fmt)
>>>
    return d

if __name__ == "__main__":
    for text, w in (("add  a0, a1, a2", 0x00c58533), ("addi a0, a0, -1", 0xfff50513),
                    ("lw   t0, 8(sp)", 0x00812283), ("sw   t0, -4(s0)", 0xfe542e23), ("lui  a0, 0x12345", 0x12345537)):
        print("%-18s %08x" % (text, w))
        print("   ", decode(w))
@@tests
from decoder import *

def field(w, **want):
    d = decode(w)
    for k, v in want.items():
        eq(getattr(d, k), v, "0x%08x の %s" % (w, k))

@test("R形式: add a0, a1, a2 と sub")
def _():
    field(0x00c58533, fmt="R", op=0x33, rd=10, f3=0, rs1=11, rs2=12, f7=0, imm=0)
    field(0x407302b3, fmt="R", rd=5, rs1=6, rs2=7, f7=0x20)

@test("I形式: addi, lw, 負の即値")
def _():
    field(0xfff50513, fmt="I", rd=10, rs1=10, f3=0, imm=-1)
    field(0x00812283, fmt="I", op=0x03, rd=5, rs1=2, f3=2, imm=8)
    field(0x80000513, imm=-2048)
    field(0x7ff00513, imm=2047)

@test("S形式: sw")
def _():
    field(0xfe542e23, fmt="S", rs1=8, rs2=5, f3=2, imm=-4)
    field(0x7eb12e23, fmt="S", rs1=2, rs2=11, imm=2044)

@test("B形式: 前と後ろへの分岐")
def _():
    field(0x00b50463, fmt="B", f3=0, rs1=10, rs2=11, imm=8)
    field(0xfeb51ee3, fmt="B", f3=1, imm=-4)
    field(0x7eb50fe3, fmt="B", imm=4094)
    field(0x80b50063, fmt="B", imm=-4096)

@test("U形式: lui と auipc")
def _():
    field(0x12345537, fmt="U", rd=10, imm=0x12345000)
    field(0xfffff597, fmt="U", op=0x17, rd=11, imm=-4096)

@test("J形式: jal")
def _():
    field(0x008000ef, fmt="J", rd=1, imm=8)
    field(0xffdff06f, fmt="J", rd=0, imm=-4)
    field(0x7ffff0ef, fmt="J", imm=0xffffe)
    field(0x001000ef, fmt="J", imm=2048)

@test("知らない opcode はエラー")
def _():
    raises(DecodeError, lambda: decode(0), "decode(0)")
@@hint
S形式は `bits(w, 31, 25) << 5 | bits(w, 11, 7)` を12ビットとして符号拡張します。下の5桁分だけ左にずらしてからORでつなぐ、という考え方はどの書式も同じです。
@@hint
B形式の即値は `bit31 << 12 | bit7 << 11 | bits(30,25) << 5 | bits(11,8) << 1` で、幅は13です。J形式は `bit31 << 20 | bits(19,12) << 12 | bit20 << 11 | bits(30,21) << 1` で、幅は21です。
@@quiz
`beq` が13ビットの距離を持てるのに、命令の中に即値のビットが12個しかないのはなぜですか？
- [ ] 符号ビットは省略されるから
- [x] いちばん下のビットは必ず0なので、書かないから
- [ ] 残りの1ビットはrdに入っているから
> 飛び先は必ず偶数番地です。わかりきった0を省き、その分だけ遠くまで届くようにしています。
