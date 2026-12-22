@@goal アセンブリの文章を読んで機械語に変える、本物のアセンブラを完成させます。
@@body
アセンブラの仕事は、1行を1命令に置き換えることです。ほとんどは表を引くだけで済みますが、1つだけ頭を使う場所があります。**まだ出てきていないラベル**です。

```asm
    beqz a0, done     # done はどこ？ まだ読んでいない
    addi a0, a0, 1
done:
    ret
```

## 2回読めばよい

解決策は、単純です。

1. **パス1**: 命令の大きさだけを数えながら最後まで進み、ラベルの番地を表に書く
2. **パス2**: もう一度最初から進み、表を見ながら機械語を作る

{{w:twopass}}

パス1で必要なのは、各行が**何バイトになるか**だけです。中身は後回しにできます。

## 疑似命令を展開する

人が書きやすい形を、本物の命令に置き換えます。

| 疑似命令 | 展開 |
|---|---|
| `mv rd, rs` | `addi rd, rs, 0` |
| `li rd, 小さい数` | `addi rd, zero, 数` |
| `li rd, 大きい数` | `lui rd, 上位20ビット` と `addi rd, rd, 下位12ビット` |
| `la rd, ラベル` | `lui` と `addi`（番地はパス2で入れる） |
| `j L` / `call f` | `jal zero, L` / `jal ra, f` |
| `ret` / `jr rs` | `jalr zero, 0(ra)` / `jalr zero, 0(rs)` |
| `beqz rs, L` | `beq rs, zero, L` |
| `bgt a, b, L` | `blt b, a, L`（入れ替える） |

## lui と addi の罠

`0x12345FFF` をレジスタに作るとします。上位 `0x12345` を `lui` で、下位 `0xFFF` を `addi` で足せばよさそうですが、`addi` の即値は**符号付き**です。`0xFFF` は4095ではなく−1になり、答えが4096だけ小さくなります。

そこで、下位12ビットが2048以上のときは、上位に1を足しておきます。どちらの場合も、次の1つの式で書けます。

```python
hi = (value + 0x800) & 0xfffff000   # 0x800 を足してから切り捨てる
lo = value - hi                     # -2048〜2047 に必ず収まる
```

## 分岐には「距離」を入れる

`beq` や `jal` に入れるのは番地ではなく、`飛び先 − いまの命令の番地` です。パス2では、いま何番地の命令を作っているかを必ず知っている必要があります。
@@deep リンカとローダ
本物の開発では、ファイルごとに別々にアセンブルして、最後にまとめます。ほかのファイルにある関数の番地は、アセンブルの時点ではわかりません。そこでアセンブラは「この場所に、あとで `printf` の番地を入れてほしい」というメモ（再配置情報）を残し、番地を仮に0として出力します。全部を並べてメモを片付けるのがリンカ、できたファイルをメモリに読み込んで動かすのがローダです。

このコースのアセンブリの課題では、必要なファイルを1つにつなげてからアセンブルすることで、リンカの代わりにしています。
@@task
`asm.py` の抜けている部分を埋めてください。1行の読み取り、命令の表、式の計算、`.word` などのデータは用意してあります。

1. `split_hi_lo(value)`: 上の式のとおり、`(hi, lo)` を返す
2. `expand(op, a)`: 表にある疑似命令を、本物の命令のリストにする
3. `assemble` のパス1: ラベルに、いまの番地 `pc` を登録し、命令の数 × 4 だけ `pc` を進める
4. `encode_one` の分岐とジャンプ: 距離を計算する

数字だけのラベル（`1:` と `1b` `1f`）の処理も用意してあります。
@@code
from encode import r_type, i_type, s_type, b_type, u_type, j_type, EncodeError

class AsmError(Exception):
    pass

NAMES = "zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6".split()
REG = {}
for i, n in enumerate(NAMES):
    REG[n] = REG["x%d" % i] = i
REG["fp"] = 8

R = {"add": (0, 0), "sub": (0, 32), "sll": (1, 0), "slt": (2, 0), "sltu": (3, 0), "xor": (4, 0), "srl": (5, 0),
     "sra": (5, 32), "or": (6, 0), "and": (7, 0), "mul": (0, 1), "mulh": (1, 1), "mulhsu": (2, 1), "mulhu": (3, 1),
     "div": (4, 1), "divu": (5, 1), "rem": (6, 1), "remu": (7, 1)}
I = {"addi": 0, "slti": 2, "sltiu": 3, "xori": 4, "ori": 6, "andi": 7}
SHIFT = {"slli": (1, 0), "srli": (5, 0), "srai": (5, 32)}
LOAD = {"lb": 0, "lh": 1, "lw": 2, "lbu": 4, "lhu": 5}
STORE = {"sb": 0, "sh": 1, "sw": 2}
BRANCH = {"beq": 0, "bne": 1, "blt": 4, "bge": 5, "bltu": 6, "bgeu": 7}
CSRI = {"csrrw": 1, "csrrs": 2, "csrrc": 3, "csrrwi": 5, "csrrsi": 6, "csrrci": 7}
CSR = {"mstatus": 0x300, "mie": 0x304, "mtvec": 0x305, "mscratch": 0x340, "mepc": 0x341, "mcause": 0x342,
       "mtval": 0x343, "mip": 0x344, "pmpcfg0": 0x3a0, "pmpaddr0": 0x3b0, "mcycle": 0xb00, "mhartid": 0xf14}
FIXED = {"ecall": 0x73, "ebreak": 0x100073, "mret": 0x30200073, "wfi": 0x10500073, "fence": 0x0ff0000f}
ESC = {"n": 10, "t": 9, "r": 13, "0": 0, "\\": 92, '"': 34, "'": 39}

# ---- 1行を読む ----
def split_args(s):
    """カンマで分ける。文字列と文字の中のカンマでは分けない"""
    out, cur, quote, i = [], "", "", 0
    while i < len(s):
        c = s[i]
        if quote:
            cur += c
            if c == "\\" and i + 1 < len(s):
                i += 1
                cur += s[i]
            elif c == quote:
                quote = ""
        elif c in "\"'":
            quote = c
            cur += c
        elif c == "#":
            break
        elif c == ",":
            out.append(cur.strip())
            cur = ""
        else:
            cur += c
        i += 1
    if cur.strip():
        out.append(cur.strip())
    return out

def parse_line(line):
    """(ラベルのリスト, 命令, 引数のリスト)"""
    s, labels = line.strip(), []
    while True:
        k = s.find(":")
        if k <= 0 or " " in s[:k].strip() or '"' in s[:k] or "'" in s[:k] or "#" in s[:k]:
            break
        labels.append(s[:k].strip())
        s = s[k + 1:].strip()
    if not s or s[0] == "#":
        return labels, None, []
    parts = s.split(None, 1)
    return labels, parts[0].lower(), split_args(parts[1]) if len(parts) > 1 else []

def text_bytes(s):
    if len(s) < 2 or s[0] != '"' or s[-1] != '"':
        raise AsmError('文字列は "..." で囲んでください')
    out, i, t = bytearray(), 0, s[1:-1]
    while i < len(t):
        if t[i] == "\\":
            i += 1
            out.append(ESC.get(t[i], ord(t[i])))
        else:
            out.extend(t[i].encode())
        i += 1
    return out

# ---- 値の計算 ----
def split_hi_lo(value):
    """lui に入れる値と addi に入れる値"""
<<<
    return value & 0xfffff000, value & 0xfff  # TODO: addi は符号付き
===
    hi = (value + 0x800) & 0xfffff000
    lo = (value - hi) & 0xffffffff
    return hi, lo - (1 << 32) if lo >= 1 << 31 else lo
>>>

def number(s):
    """数か文字なら整数、そうでなければ None"""
    if s[0] == "'":
        return ESC[s[2]] if s[1] == "\\" else ord(s[1])
    neg = s[0] == "-"
    t = s[1:] if neg else s
    if not t or not t[0].isdigit():
        return None
    try:
        v = int(t, 0)
    except ValueError:
        return None
    return -v if neg else v

class Symbols:
    def __init__(self):
        self.table = {}      # ラベルと .equ の値
        self.local = []      # 数字だけのラベル (名前, 番地)

    def value(self, s, pc=0):
        s = s.strip()
        if s == ".":                                 # いまの番地
            return pc
        if s.startswith("%hi("):
            return split_hi_lo(self.value(s[4:-1], pc))[0]
        if s.startswith("%lo("):
            return split_hi_lo(self.value(s[4:-1], pc))[1]
        v = number(s)
        if v is not None:
            return v
        for i in range(len(s) - 1, 0, -1):           # 「ラベル+4」や「A-B」
            if s[i] in "+-" and s[i - 1] != "(":
                r = self.value(s[i + 1:], pc)
                return self.value(s[:i], pc) + (r if s[i] == "+" else -r)
        if s[-1] in "bf" and s[:-1].isdigit():       # 1b, 1f
            hits = [a for n, a in self.local if n == s[:-1] and (a <= pc if s[-1] == "b" else a > pc)]
            if hits:
                return hits[-1] if s[-1] == "b" else hits[0]
        if s in self.table:
            return self.table[s]
        raise AsmError("「%s」というラベルや定数はありません" % s)

# ---- 疑似命令 ----
def expand(op, a, sym):
    """[(命令, 引数), ...]"""
    if op == "nop":
        return [("addi", ["zero", "zero", "0"])]
    if op == "li":
        v = sym.value(a[1])
        v = ((v + (1 << 31)) & 0xffffffff) - (1 << 31)
        if -2048 <= v < 2048:
            return [("addi", [a[0], "zero", str(v)])]
        return [("lui", [a[0], "%%hi(%d)" % v]), ("addi", [a[0], a[0], "%%lo(%d)" % v])]
    if op == "la":
        return [("lui", [a[0], "%%hi(%s)" % a[1]]), ("addi", [a[0], a[0], "%%lo(%s)" % a[1]])]
<<<
    # TODO: mv, j, call, jr, ret, beqz, bnez, bgt, ble
===
    if op == "mv":
        return [("addi", [a[0], a[1], "0"])]
    if op in ("j", "tail"):
        return [("jal", ["zero", a[0]])]
    if op == "call":
        return [("jal", ["ra", a[0]])]
    if op == "jr":
        return [("jalr", ["zero", "0(%s)" % a[0]])]
    if op == "ret":
        return [("jalr", ["zero", "0(ra)"])]
    if op == "beqz":
        return [("beq", [a[0], "zero", a[1]])]
    if op == "bnez":
        return [("bne", [a[0], "zero", a[1]])]
    if op == "bgt":
        return [("blt", [a[1], a[0], a[2]])]
    if op == "ble":
        return [("bge", [a[1], a[0], a[2]])]
>>>
    if op == "jal" and len(a) == 1: return [("jal", ["ra", a[0]])]
    if op == "jalr" and len(a) == 1: return [("jalr", ["ra", "0(%s)" % a[0]])]
    if op == "jalr" and len(a) == 3: return [("jalr", [a[0], "%s(%s)" % (a[2], a[1])])]
    if op == "bltz": return [("blt", [a[0], "zero", a[1]])]
    if op == "bgez": return [("bge", [a[0], "zero", a[1]])]
    if op == "bgtz": return [("blt", ["zero", a[0], a[1]])]
    if op == "blez": return [("bge", ["zero", a[0], a[1]])]
    if op == "bgtu": return [("bltu", [a[1], a[0], a[2]])]
    if op == "bleu": return [("bgeu", [a[1], a[0], a[2]])]
    if op == "not": return [("xori", [a[0], a[1], "-1"])]
    if op == "neg": return [("sub", [a[0], "zero", a[1]])]
    if op == "seqz": return [("sltiu", [a[0], a[1], "1"])]
    if op == "snez": return [("sltu", [a[0], "zero", a[1]])]
    if op == "csrr": return [("csrrs", [a[0], a[1], "zero"])]
    if op in ("csrw", "csrs", "csrc"): return [("csrr" + op[3], ["zero", a[0], a[1]])]
    if op in ("csrwi", "csrsi", "csrci"): return [("csrr" + op[3:], ["zero", a[0], a[1]])]
    return [(op, a)]

# ---- 1命令を機械語に ----
def reg(s):
    if s not in REG:
        raise AsmError("「%s」はレジスタ名ではありません" % s)
    return REG[s]

def memory_arg(s, sym):
    """'8(sp)' -> (8, 2)"""
    k = s.rfind("(")
    if k < 0 or s[-1] != ")":
        raise AsmError("「オフセット(レジスタ)」の形で書いてください: %s" % s)
    return (sym.value(s[:k]) if s[:k].strip() else 0), reg(s[k + 1:-1].strip())

def encode_one(op, a, pc, sym):
    if op in R:
        f3, f7 = R[op]
        return r_type(f7, reg(a[2]), reg(a[1]), f3, reg(a[0]))
    if op in I:
        return i_type(sym.value(a[2]), reg(a[1]), I[op], reg(a[0]))
    if op in SHIFT:
        f3, f7 = SHIFT[op]
        return r_type(f7, sym.value(a[2]) & 31, reg(a[1]), f3, reg(a[0]), 0x13)
    if op in LOAD:
        off, base = memory_arg(a[1], sym)
        return i_type(off, base, LOAD[op], reg(a[0]), 0x03)
    if op in STORE:
        off, base = memory_arg(a[1], sym)
        return s_type(off, reg(a[0]), base, STORE[op])
    if op in BRANCH:
<<<
        return b_type(0, reg(a[1]), reg(a[0]), BRANCH[op])  # TODO: 0 を正しい距離に
===
        return b_type(sym.value(a[2], pc) - pc, reg(a[1]), reg(a[0]), BRANCH[op])
>>>
    if op == "jal":
<<<
        return j_type(0, reg(a[0]))                         # TODO
===
        return j_type(sym.value(a[1], pc) - pc, reg(a[0]))
>>>
    if op == "jalr":
        off, base = memory_arg(a[1], sym)
        return i_type(off, base, 0, reg(a[0]), 0x67)
    if op in ("lui", "auipc"):
        v = sym.value(a[1])
        if not a[1].startswith("%hi("):
            v <<= 12
        return u_type(v, reg(a[0]), 0x37 if op == "lui" else 0x17)
    if op in CSRI:
        n = CSR[a[1]] if a[1] in CSR else sym.value(a[1])
        src = sym.value(a[2]) & 31 if CSRI[op] >= 5 else reg(a[2])
        return n << 20 | src << 15 | CSRI[op] << 12 | reg(a[0]) << 7 | 0x73
    if op in FIXED:
        return FIXED[op]
    raise AsmError("「%s」という命令はありません" % op)

# ---- データ ----
def data_size(op, a, pc, sym):
    if op in (".word", ".half", ".byte"): return len(a) * {".word": 4, ".half": 2, ".byte": 1}[op]
    if op in (".asciz", ".string"): return sum(len(text_bytes(x)) + 1 for x in a)
    if op == ".ascii": return sum(len(text_bytes(x)) for x in a)
    if op in (".space", ".zero", ".skip"): return sym.value(a[0])
    if op in (".align", ".p2align"): return -pc % (1 << sym.value(a[0]))
    if op == ".balign": return -pc % sym.value(a[0])
    return 0                                     # .text や .globl は大きさを持たない

def data_bytes(op, a, pc, sym):
    if op in (".word", ".half", ".byte"):
        n = {".word": 4, ".half": 2, ".byte": 1}[op]
        return b"".join((sym.value(x, pc) & ((1 << 8 * n) - 1)).to_bytes(n, "little") for x in a)
    if op in (".asciz", ".string"): return b"".join(bytes(text_bytes(x)) + b"\0" for x in a)
    if op == ".ascii": return b"".join(bytes(text_bytes(x)) for x in a)
    return bytes(data_size(op, a, pc, sym))

# ---- 2パス ----
def assemble(source, base=0x80000000):
    """(機械語の bytes, ラベルの辞書)"""
    sym, items, pc, no = Symbols(), [], base, 0
    try:
        # パス1: 番地を決める
        for line in source.split("\n"):
            no += 1
            labels, op, a = parse_line(line)
            for name in labels:
                if name.isdigit():
                    sym.local.append((name, pc))
                else:
<<<
                    pass  # TODO: 二重定義なら AsmError。そうでなければ番地を登録
===
                    if name in sym.table:
                        raise AsmError("ラベル %s が2回定義されています" % name)
                    sym.table[name] = pc
>>>
            if op is None:
                continue
            if op in (".equ", ".set"):
                sym.table[a[0]] = sym.value(a[1])
            elif op[0] == ".":
                items.append((no, pc, op, a))
                pc += data_size(op, a, pc, sym)
            else:
                for real, args in expand(op, a, sym):
                    items.append((no, pc, real, args))
<<<
                    # TODO: pc を進める
===
                    pc += 4
>>>
        # パス2: 機械語を作る
        out = bytearray()
        for no, pc, op, a in items:
            if op[0] == ".":
                out.extend(data_bytes(op, a, pc, sym))
            else:
                out.extend(encode_one(op, a, pc, sym).to_bytes(4, "little"))
    except (AsmError, EncodeError) as e:
        raise AsmError("%d行目: %s" % (no, e))
    except IndexError:
        raise AsmError("%d行目: 引数が足りません" % no)
    return bytes(out), sym.table

DEMO = """
_start:
    li   a0, 0
    li   t0, 1
loop:
    bgt  t0, t1, done     # t1 が 0 のままなので、すぐ抜ける
    add  a0, a0, t0
    addi t0, t0, 1
    j    loop
done:
    li   a1, 0x12345fff
    ecall
"""

if __name__ == "__main__":
    code, labels = assemble(DEMO)
    for i in range(0, len(code), 4):
        print("%08x: %08x" % (0x80000000 + i, int.from_bytes(code[i:i + 4], "little")))
    for name in sorted(labels):
        print("%-8s = 0x%08x" % (name, labels[name]))
@@tests
from asm import *

def words(src):
    code, sym = assemble(src)
    return [int.from_bytes(code[i:i + 4], "little") for i in range(0, len(code), 4)]

def same(src, want):
    got = words(src)
    eq(["%08x" % w for w in got], ["%08x" % w for w in want], src.strip().split("\n")[0].strip() + " など")

@test("lui と addi への分け方")
def _():
    for v in (0, 1, 0x7ff, 0x800, 0xfff, 0x1000, 0x12345fff, 0x7fffffff, 0x80000000, 0xffffffff):
        hi, lo = split_hi_lo(v)
        ok(-2048 <= lo <= 2047, "split_hi_lo(0x%x) の lo=%d が addi に入りません" % (v, lo))
        ok(hi & 0xfff == 0, "split_hi_lo(0x%x) の hi の下12ビットは 0 にしてください" % v)
        eqx((hi + lo) & 0xffffffff, v, "split_hi_lo(0x%x) を足し戻した値" % v)

@test("ふつうの命令")
def _():
    same("add a0, a1, a2\naddi a0, a0, -1\nlw t0, 8(sp)\nsw t0, -4(s0)\nsrai a0, a0, 3", [0x00c58533, 0xfff50513, 0x00812283, 0xfe542e23, 0x40355513])

@test("疑似命令の展開")
def _():
    same("mv a0, a1\nli a0, 5\nret\njr t0", [0x00058513, 0x00500513, 0x00008067, 0x00028067])
    same("li a0, 0x12345678", [0x12345537, 0x67850513])
    same("li a1, 0x12345fff", [0x123465b7, 0xfff58593])

@test("ラベルと分岐（前と後ろ）")
def _():
    same("a: beq a0, a1, b\n bne a0, a1, a\nb: j a\n call b", [0x00b50463, 0xfeb51ee3, 0xff9ff06f, 0xffdff0ef])
    same("top: beqz a0, top\n bnez a0, top\n bgt a0, a1, top\n ble a0, a1, top", [0x00050063, 0xfe051ee3, 0xfea5cce3, 0xfea5dae3])

@test("ラベルの番地とデータ")
def _():
    code, sym = assemble("li a0, 0x12345\nla a1, msg\nret\nmsg: .asciz \"Hi, #1\\n\"\n.align 2\nend: .word end, 1")
    eqx(sym["msg"], 0x80000014, "msg の番地")
    eqx(sym["end"], 0x8000001c, "end の番地")
    eq(code[20:28], b"Hi, #1\n\0", "文字列")
    eq(code[28:36], b"\x1c\0\0\x80\x01\0\0\0", ".word")

@test("間違いを行番号つきで断る")
def _():
    for src, key in (("nop\nfoo a0", "2行目"), ("j nowhere", "nowhere"), ("x: nop\nx: nop", "2行目"), ("addi a0, a0, 5000", "1行目")):
        try:
            assemble(src)
        except AsmError as e:
            ok(key in str(e), "エラー文に「%s」がありません: %s" % (key, e))
        else:
            raise Fail("間違ったプログラム %r を受け付けてしまいました" % src)

@test("自分のCPUで動く")
def _():
    from cpu import CPU
    from ram import RAM
    code, sym = assemble("""
_start: li a0, 48
        li a1, 36
gcd:    beqz a1, end
        rem t0, a0, a1
        mv a0, a1
        mv a1, t0
        j gcd
end:    ecall
""")
    m = RAM(4096, 0x80000000)
    m.data[0:len(code)] = code
    c = CPU(m).run(1000)
    ok(c.halted, "プログラムが終わりませんでした")
    eq(c.regs.read(10), 12, "48 と 36 の最大公約数")
@@hint
`split_hi_lo` は `hi = (value + 0x800) & 0xfffff000`、`lo = value - hi` です。valueが `0xffffffff` のときは hi が0になり、loは−1になってほしいので、差を32ビットに丸めてから符号付きに直します。
@@hint
パス1のラベル登録は `sym.table[name] = pc` です。展開した命令1つにつき `pc += 4` します。`li` や `la` が2命令になることがあるので、ループの中で進めてください。
@@hint
分岐は `b_type(sym.value(a[2], pc) - pc, ...)`、`jal` は `j_type(sym.value(a[1], pc) - pc, ...)` です。
@@quiz
パス1で `la a0, msg` に必ず2命令分の場所を取るのは、なぜですか？
- [x] msgの番地がまだ決まっておらず、1命令で足りるかどうか判断できないから
- [ ] laは処理に時間がかかるので、間を空ける必要があるから
- [ ] luiが必ず偶数番目に来なければならないから
> 大きさが後から変わると、その後ろのラベルが全部ずれます。安全な側に決めておけば、2回読むだけで済みます。もっと詰めたいときは、決まるまで何度も繰り返します（リンカの「リラクゼーション」という最適化です）。
