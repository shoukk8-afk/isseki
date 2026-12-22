@@goal CPUに、割り込みと例外の仕組み、そして権限の区別を加えます。OSが成り立つための土台です。
@@body
いまのCPUは、プログラムが無限ループに入ると、永遠に戻ってきません。悪意のあるプログラムが、ほかのメモリを読むのも止められません。**OSがプログラムより強い立場に立つには、ハードウェアの助けが必要です。**

必要なのは2つです。いつでも割って入れる仕組みと、できることの差です。

## 2つの権限

RISC-VのCPUは、いまどの権限で動いているかを覚えています。

- **マシンモード（M、値は3）**: 何でもできる。電源投入時はここ。カーネルが動く
- **ユーザーモード（U、値は0）**: 特別な命令や設定用のレジスタを使えない。普通のプログラムが動く

本格的なOS向けには、中間にスーパーバイザモード（S）もあります。このコースでは、マイコン用のOSと同じように、MとUだけを使います。

## トラップ：強制的に飛ばされる

次のどれかが起きると、CPUは実行中の流れを中断して、決められた番地へ飛びます。これがトラップです。

| 原因 | mcause | 例 |
|---|---|---|
| タイマー割り込み | 0x80000007 | 時間が来た |
| 不正な命令 | 2 | ユーザーモードで特権命令を使った |
| 読めない／書けない番地 | 5／7 | でたらめなポインタ |
| Uモードのecall | 8 | OSへのお願い |
| Mモードのecall | 11 | |

割り込みはプログラムと無関係に起き、例外は実行した命令が原因で起きます。CPUの動きは、どちらもほとんど同じです。

## CPUが自動でするのは、これだけ

{{w:trapflow}}

トラップが起きると、CPUは制御用レジスタ（CSR）に状況を記録します。

1. `mepc` に、中断した命令の番地
2. `mcause` に、原因
3. `mstatus` の中で、いまの割り込み許可MIE（ビット3）をMPIE（ビット7）に、いまの権限をMPP（ビット11〜12）に控える
4. MIEを0にする（ハンドラの途中で、また割り込まれないように）
5. 権限をMにして、`mtvec` の番地へ飛ぶ

`mret` 命令は、その逆です。MPPの権限に戻り、MPIEをMIEに戻し、`mepc` へ飛びます。

レジスタ32本は**保存してくれません**。それは次のレッスンで、ソフトウェアが行います。ハードウェアは最低限のことだけをして、残りをソフトウェアに任せる。RISC-Vらしい割り切りです。
@@deep 権限の階段
x86にはリング0からリング3まで4段の権限がありますが、WindowsもLinuxも、実際に使うのは0（カーネル）と3（アプリ）のほぼ2段です。その後、仮想化のために、リング0より下の層が加わりました。CPUの中には、さらに下で動く管理用のプログラムもあります。

RISC-VのMモードは、通常はOpenSBIのようなファームウェアが使います。LinuxはSモードで動き、時計や再起動などの機種ごとの違いは、Mモードに `ecall` で頼みます。アプリがOSに頼むのと同じ仕組みが、1段下でもう一度使われているわけです。
@@task
`trap.py` の `TrapCPU` を完成させてください。前に作った `CPU` を受け継ぎ、足りない部分だけを書き足します。

1. `trap(cause, tval)`: 上の手順1〜5。飛び先を `self.pc` に入れる
2. `mret()`: 逆の操作。戻り先の番地を返す
3. `system(d, nxt)`: `ecall` ならトラップ、`csrrw` などのCSR命令なら読み書き。**ユーザーモードで `mret` やCSR命令を使ったら、不正な命令（2）**にする
4. `step()`: 命令の前に、タイマー割り込みを受け付けるか調べる

タイマー割り込みを受け付ける条件は、「時間が来ている」かつ「`mie` のビット7が1」かつ「ユーザーモードか、MIEが1」です。
@@code
from cpu import CPU
from ram import BusError
from decoder import DecodeError

MSTATUS, MIE, MTVEC, MSCRATCH = 0x300, 0x304, 0x305, 0x340
MEPC, MCAUSE, MTVAL = 0x341, 0x342, 0x343
BIT_MIE, BIT_MPIE = 1 << 3, 1 << 7
MPP_SHIFT = 11
TIMER_IRQ = 0x80000007
FOREVER = 1 << 62

class TrapCPU(CPU):
    def __init__(self, bus, pc=0x80000000):
        super().__init__(bus, pc)
        self.priv = 3                 # 3: マシンモード, 0: ユーザーモード
        self.csr = {MSTATUS: 0, MIE: 0, MTVEC: 0, MSCRATCH: 0, MEPC: 0, MCAUSE: 0, MTVAL: 0,
                    0x3a0: 0, 0x3b0: 0, 0xf14: 0}
        self.timer_at = FOREVER       # count がこの値に達したら時間切れ
        self.traps = 0

    def trap(self, cause, tval=0):
        """トラップに入る"""
        csr = self.csr
        if csr[MTVEC] == 0:
            raise RuntimeError("トラップが起きましたが mtvec が未設定です（原因 0x%x, pc 0x%x, 番地 0x%x）" % (cause, self.pc, tval))
        self.traps += 1
        s = csr[MSTATUS]
<<<
        # TODO: 手順1〜5
===
        csr[MEPC] = self.pc
        csr[MCAUSE] = cause
        csr[MTVAL] = tval
        s &= ~(BIT_MPIE | 3 << MPP_SHIFT)
        if s & BIT_MIE:
            s |= BIT_MPIE
        s &= ~BIT_MIE
        s |= self.priv << MPP_SHIFT
        csr[MSTATUS] = s
        self.priv = 3
        self.pc = csr[MTVEC]
>>>

    def mret(self):
        """トラップから戻る。次に実行する番地を返す"""
        s = self.csr[MSTATUS]
<<<
        return 0  # TODO: 権限を MPP に、MIE を MPIE に戻す。そのあと MPIE=1, MPP=0 にする
===
        self.priv = 3 if (s >> MPP_SHIFT) & 3 else 0
        self.csr[MSTATUS] = (BIT_MIE if s & BIT_MPIE else 0) | BIT_MPIE
        return self.csr[MEPC]
>>>

    def system(self, d, nxt):
        """opcode 0x73 の命令。次の PC を返す"""
        n = d.imm & 0xfff
        if d.f3 == 0 and n == 0:                 # ecall
<<<
            return nxt  # TODO: 原因は、ユーザーモードなら 8、マシンモードなら 11
===
            self.trap(8 if self.priv == 0 else 11)
            return self.pc
>>>
<<<
        # TODO: ここから下は特権命令。ユーザーモードなら trap(2)
===
        if self.priv != 3:
            self.trap(2)
            return self.pc
>>>
        if d.f3 == 0:
            if n == 0x302:                       # mret
                return self.mret()
            if n == 0x105:                       # wfi（割り込みを待つ）: ここでは何もしない
                return nxt
            self.trap(3)                         # ebreak
            return self.pc
        if n not in self.csr:
            self.trap(2)
            return self.pc
        old = self.csr[n]
        src = d.rs1 if d.f3 & 4 else self.regs.read(d.rs1)
        kind = d.f3 & 3
<<<
        # TODO: kind が 1 なら書き換え、2 なら src のビットを立てる、3 なら下ろす
===
        if kind == 1:
            self.csr[n] = src
        elif kind == 2:
            self.csr[n] = old | src
        else:
            self.csr[n] = old & ~src
>>>
        self.regs.write(d.rd, old)
        return nxt

    def timer_ready(self):
        """いま、タイマー割り込みを受け付けるか"""
<<<
        return False  # TODO
===
        return (self.count >= self.timer_at and self.csr[MIE] & 0x80 != 0
                and (self.priv < 3 or self.csr[MSTATUS] & BIT_MIE != 0))
>>>

    def step(self):
        if self.count >= self.timer_at and self.timer_ready():
            self.trap(TIMER_IRQ)
        try:
            super().step()
        except BusError as e:                    # 使えない番地
            try:
                op = self.bus.load(self.pc, 4) & 127
                self.trap(7 if op == 0x23 else 5, self.pc)
            except BusError:
                self.trap(1, self.pc)            # 命令そのものが読めない
        except (DecodeError, NotImplementedError):
            self.trap(2)

if __name__ == "__main__":
    from asm import assemble
    from ram import RAM
    code, labels = assemble("""
_start:
    la    t0, handler
    csrw  mtvec, t0
    li    t0, 0x80
    csrw  mie, t0
    csrsi mstatus, 8        # 割り込みを許可
spin:
    addi  s1, s1, 1         # ひたすら数える
    j     spin
handler:
    addi  s0, s0, 1         # 割り込みの回数
    mret
""")
    ram = RAM(4096, 0x80000000)
    ram.data[0:len(code)] = code
    cpu = TrapCPU(ram)
    for i in range(5):
        cpu.timer_at = cpu.count + 100
        for _ in range(300):
            if cpu.traps > i:
                break
            cpu.step()
        cpu.timer_at = FOREVER
        cpu.step(); cpu.step()
        print("%3d命令目に割り込み %d 回目。その間に spin は %d まで数えた" % (cpu.count, cpu.regs.read(8), cpu.regs.read(9)))
@@tests
from trap import *
from asm import assemble
from ram import RAM

def boot(src):
    code, sym = assemble(src)
    m = RAM(8192, 0x80000000)
    m.data[0:len(code)] = code
    return TrapCPU(m), sym

def steps(c, n):
    for _ in range(n):
        c.step()

@test("CSR命令の読み書き")
def _():
    c, s = boot("li t0, 0x1234\ncsrw mscratch, t0\ncsrr a0, mscratch\nli t1, 0x0f\ncsrrs a1, mscratch, t1\ncsrrc a2, mscratch, t1\ncsrr a3, mscratch\ncsrrwi a4, mscratch, 9\ncsrr a5, mscratch")
    steps(c, 10)
    eq([c.regs.read(i) for i in (10, 11, 12, 13, 14, 15)], [0x1234, 0x1234, 0x123f, 0x1230, 0x1230, 9], "a0〜a5")

@test("ecall でトラップに入る")
def _():
    c, s = boot("la t0, h\ncsrw mtvec, t0\ncsrsi mstatus, 8\nhere: ecall\nnop\nh: nop")
    steps(c, 5)
    eqx(c.pc, s["h"], "飛んだ先の pc")
    eqx(c.csr[MEPC], s["here"], "mepc")
    eq(c.csr[MCAUSE], 11, "mcause")
    eqx(c.csr[MSTATUS], 0x1880, "mstatus（MIE=0, MPIE=1, MPP=3）")

@test("mret で戻る")
def _():
    c, s = boot("la t0, back\ncsrw mepc, t0\nli t0, 0x80\ncsrw mstatus, t0\nmret\nnop\nback: nop")
    steps(c, 6)
    eqx(c.pc, s["back"], "戻った先の pc")
    eq(c.priv, 0, "戻ったあとの権限")
    eqx(c.csr[MSTATUS], 0x88, "mstatus（MIE=1, MPIE=1, MPP=0）")

@test("ユーザーモードの ecall と特権命令")
def _():
    src = "la t0, h\ncsrw mtvec, t0\nla t0, user\ncsrw mepc, t0\ncsrw mstatus, zero\nmret\nuser: %s\nh: nop"
    c, s = boot(src % "ecall")
    steps(c, 9)
    eq((c.csr[MCAUSE], c.priv), (8, 3), "ecall の (mcause, 権限)")
    eqx(c.csr[MSTATUS] & 0x1800, 0, "MPP（ユーザーモードから来た）")
    for bad in ("csrr a0, mscratch", "mret", "csrw mtvec, zero"):
        c, s = boot(src % bad)
        steps(c, 9)
        eq((c.csr[MCAUSE], c.pc), (2, s["h"]), "ユーザーモードの %s の (mcause, pc)" % bad)

@test("タイマー割り込み")
def _():
    c, s = boot("la t0, h\ncsrw mtvec, t0\nli t0, 0x80\ncsrw mie, t0\ncsrsi mstatus, 8\nspin: j spin\nh: nop")
    c.timer_at = 20
    steps(c, 20)
    eqx(c.pc, s["spin"], "20命令目までの pc")
    c.step()
    eqx(c.csr[MCAUSE], TIMER_IRQ, "mcause")
    eqx(c.csr[MEPC], s["spin"], "mepc")

@test("許可していない割り込みは受け付けない")
def _():
    c, s = boot("la t0, h\ncsrw mtvec, t0\nli t0, 0x80\ncsrw mie, t0\nspin: j spin\nh: nop")
    c.timer_at = 0
    steps(c, 30)
    eq(c.traps, 0, "MIE=0 のマシンモードでのトラップの回数")
    c, s = boot("la t0, h\ncsrw mtvec, t0\ncsrsi mstatus, 8\nspin: j spin\nh: nop")
    c.timer_at = 0
    steps(c, 30)
    eq(c.traps, 0, "mie=0 でのトラップの回数")

@test("使えない番地は例外になる")
def _():
    c, s = boot("la t0, h\ncsrw mtvec, t0\nbad: lw a0, 0(zero)\nh: nop")
    steps(c, 4)
    eq((c.csr[MCAUSE], c.csr[MEPC]), (5, s["bad"]), "(mcause, mepc)")
@@hint
`trap` の `mstatus` は、①MPIEとMPPを消す ②MIEが1ならMPIEを立てる ③MIEを消す ④`self.priv << 11` を足す、の順に組み立てます。
@@hint
`system` の中で `self.trap(...)` を呼ぶと、`self.pc` が飛び先に変わっています。だから `return self.pc` とすれば、次はハンドラから実行されます。
@@hint
`mret` のあとの `mstatus` は、「MPIEが1だったならMIEを1」と「MPIEは1」と「MPPは0」です。
@@quiz
トラップに入ったとき、CPUが自動的に割り込みを禁止する（MIEを0にする）のは、なぜですか？
- [x] レジスタを保存し終わる前にまた割り込まれると、mepcなどが上書きされて、戻れなくなるから
- [ ] 割り込みの処理を速く終わらせるため
- [ ] 同じ原因の割り込みは、1回しか起きないから
> `mepc` や `mcause` は1組しかありません。安全に保存し終えてから、ソフトウェアが自分で再び許可すれば、割り込みの中の割り込みも扱えます。
