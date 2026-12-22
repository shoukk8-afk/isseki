@@goal 割り込まれたプログラムが何も気づかないように、レジスタを全部しまって、元どおりに返します。
@@body
タイマー割り込みは、プログラムの**どの命令の間にでも**入ってきます。割り込まれた側は、心の準備ができていません。t0に大事な途中の値が入っているかもしれないのです。

だから、割り込みハンドラには厳しい条件が付きます。

> 戻ったとき、32本のレジスタが1本残らず、割り込まれる直前と同じでなければならない。

## 最初の1本を、どうやって空けるか

レジスタをメモリにしまうには、しまう先の番地を持つレジスタが1本必要です。でも、全部のレジスタに大事な値が入っています。1本も自由に使えません。

この行き詰まりを解くのが、`mscratch` という予備のCSRと、**1命令で値を入れ替える** `csrrw` です。あらかじめ `mscratch` に、しまう場所の番地を入れておきます。

```asm
trap_entry:
    csrrw t6, mscratch, t6    # t6 と mscratch を入れ替える
```

これだけで、t6はしまう場所を指し、元のt6はmscratchに避難しています。何も失われていません。

## しまう場所の形

32ワード（128バイト）の領域を、**コンテキスト**と呼びます。並び方は次のように決めます。

| 位置 | 中身 |
|---|---|
| 0 | mepc（中断した番地） |
| 4 × i | レジスタ xi （i = 1〜31） |

x0はいつも0なので、しまう必要がありません。空いた0番目の場所に、mepcを入れています。

{{w:context}}

## 流れ

1. `csrrw` で、t6をコンテキストの番地にする
2. x1〜x30をしまう
3. mscratchから元のt6（x31）を取り出して、しまう
4. mepcをしまう
5. カーネル用のスタックに切り替えて、`trap_handler(コンテキスト, mcause)` を呼ぶ
6. 戻り値a0が、**これから再開するコンテキスト**
7. `trap_return` で、全部を元に戻して `mret`

手順6が、あとで大きな意味を持ちます。ハンドラが違うコンテキストを返せば、**別のプログラムに戻る**ことができます。マルチタスクは、この1か所の工夫だけで実現します。

## 次の時刻を予約する

このマシンの時計 `mtime`（0x0200BFF8）は、進み続ける64ビットの数です。`mtimecmp`（0x02004000）に書いた値に達すると、割り込みが起きます。ハンドラは、次の時刻を書いて予約し直します。書き直さない限り、割り込みの要求は出たままになります。

32ビットのCPUで64ビットの値を書くときは、途中で「小さすぎる時刻」にならないように、先に上半分を最大値にしてから下、上の順に書きます。
@@deep 割り込みの中で、してはいけないこと
割り込みは、プログラムがデータを書き換えている途中にも入ります。`malloc` が空き領域のリストをつなぎ替えている最中に割り込みが入り、その中でまた `malloc` を呼ぶと、リストが壊れます。UNIXのシグナルハンドラの中で `printf` を呼んではいけないのも、同じ理由です。

OSのカーネルでは、割り込みの中では最低限のこと（装置からデータを取り出し、印を付ける）だけをして、残りを後で普通の処理として行います。Linuxでは、前半をハードIRQ、後半をソフトIRQやワークキューなどで処理しています。
@@task
`trap.s` を完成させてください。

1. `trap_entry` の後半: x1〜x30の保存は書いてあります。元のt6とmepcをしまい、`mscratch` をコンテキストの番地に戻し、`a0` にコンテキスト、`a1` に `mcause` を入れて、カーネルのスタックで `trap_handler` を呼ぶ
2. `trap_return`: a0のコンテキストから全部を復元して `mret`。次のトラップに備えて `mscratch` も設定する
3. `timer_next`: `mtimecmp` に `mtime + TICK` を書く。`mtime` の読み出しは、この課題では下の32ビットだけで構いません

`trap_handler` は、次のレッスン以降で中身を作ります。ここではテストの側が用意します。
@@code
.equ MTIME, 0x0200bff8
.equ MTIMECMP, 0x02004000
.equ TICK, 2000               # 割り込みの間隔

.text
# a0 = 最初に使うコンテキスト
trap_init:
    csrw mscratch, a0
    la   t0, trap_entry
    csrw mtvec, t0
    ret

.align 2
trap_entry:
    csrrw t6, mscratch, t6    # t6 = コンテキスト、mscratch = 元の t6
    sw   x1, 4(t6)
    sw   x2, 8(t6)
    sw   x3, 12(t6)
    sw   x4, 16(t6)
    sw   x5, 20(t6)
    sw   x6, 24(t6)
    sw   x7, 28(t6)
    sw   x8, 32(t6)
    sw   x9, 36(t6)
    sw   x10, 40(t6)
    sw   x11, 44(t6)
    sw   x12, 48(t6)
    sw   x13, 52(t6)
    sw   x14, 56(t6)
    sw   x15, 60(t6)
    sw   x16, 64(t6)
    sw   x17, 68(t6)
    sw   x18, 72(t6)
    sw   x19, 76(t6)
    sw   x20, 80(t6)
    sw   x21, 84(t6)
    sw   x22, 88(t6)
    sw   x23, 92(t6)
    sw   x24, 96(t6)
    sw   x25, 100(t6)
    sw   x26, 104(t6)
    sw   x27, 108(t6)
    sw   x28, 112(t6)
    sw   x29, 116(t6)
    sw   x30, 120(t6)
<<<
    # TODO: mscratch にある元の t6 を 124(t6) へ
    # TODO: mepc を 0(t6) へ
    # TODO: mscratch をコンテキストの番地に戻す
    # TODO: a0 = コンテキスト, a1 = mcause, sp = kstack_top にして call trap_handler
===
    csrr t0, mscratch
    sw   t0, 124(t6)
    csrr t0, mepc
    sw   t0, 0(t6)
    csrw mscratch, t6
    mv   a0, t6
    csrr a1, mcause
    la   sp, kstack_top
    call trap_handler
>>>
    # ここから下は trap_return へ続く

# a0 = 再開するコンテキスト。戻ってこない
trap_return:
<<<
    # TODO: mscratch に a0、mepc に 0(a0) を入れる
    # TODO: t6 にコンテキストを移し、x1〜x30 を読み戻し、最後に x31 (t6) を読む
===
    csrw mscratch, a0
    lw   t0, 0(a0)
    csrw mepc, t0
    mv   t6, a0
    lw   x1, 4(t6)
    lw   x2, 8(t6)
    lw   x3, 12(t6)
    lw   x4, 16(t6)
    lw   x5, 20(t6)
    lw   x6, 24(t6)
    lw   x7, 28(t6)
    lw   x8, 32(t6)
    lw   x9, 36(t6)
    lw   x10, 40(t6)
    lw   x11, 44(t6)
    lw   x12, 48(t6)
    lw   x13, 52(t6)
    lw   x14, 56(t6)
    lw   x15, 60(t6)
    lw   x16, 64(t6)
    lw   x17, 68(t6)
    lw   x18, 72(t6)
    lw   x19, 76(t6)
    lw   x20, 80(t6)
    lw   x21, 84(t6)
    lw   x22, 88(t6)
    lw   x23, 92(t6)
    lw   x24, 96(t6)
    lw   x25, 100(t6)
    lw   x26, 104(t6)
    lw   x27, 108(t6)
    lw   x28, 112(t6)
    lw   x29, 116(t6)
    lw   x30, 120(t6)
    lw   t6, 124(t6)          # 最後に自分自身
>>>
    mret

# 次のタイマー割り込みを予約する
timer_next:
<<<
    ret                       # TODO
===
    li   t0, MTIME
    lw   t1, 0(t0)
    lw   t2, 4(t0)
    li   t3, TICK
    add  t3, t1, t3           # 下の32ビット
    sltu t1, t3, t1           # 桁上がり
    add  t2, t2, t1
    li   t0, MTIMECMP
    li   t1, -1
    sw   t1, 4(t0)            # 途中で割り込まれないように、先に上を最大に
    sw   t3, 0(t0)
    sw   t2, 4(t0)
    ret
>>>

.bss
.align 4
.space 2048
kstack_top:
.text
@@use uart.s
@@driver
max 60000
nohalt
---
# タイマー割り込みのたびに「tick」と表示する。その間、本体は計算を続ける
_start:
    la   sp, boot_stack
    la   a0, ctx0
    call trap_init
    call timer_next
    li   t0, 0x80
    csrw mie, t0              # タイマー割り込みを受け取る
    csrsi mstatus, 8          # 割り込みを許可
    li   s0, 0
work:
    addi s0, s0, 1
    la   t0, ticks
    lw   t0, 0(t0)
    li   t1, 5
    blt  t0, t1, work
    csrci mstatus, 8
    la   a0, msg2
    call uart_puts
    mv   a0, s0
    call uart_hex
    li   a0, 10
    call uart_putc
    ebreak
trap_handler:                 # a0 = コンテキスト, a1 = mcause
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    mv   s0, a0
    li   t0, 0x80000007
    bne  a1, t0, 9f           # タイマー以外なら止まる
    la   t0, ticks
    lw   t1, 0(t0)
    addi t1, t1, 1
    sw   t1, 0(t0)
    la   a0, msg
    call uart_puts
    call timer_next
    mv   a0, s0
    lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
    ret
9:  li   t0, 0x100000
    li   t1, 0x5555
    sw   t1, 0(t0)
    j    9b
.data
msg:  .asciz "tick\n"
msg2: .asciz "work loops: 0x"
.bss
.align 4
ctx0: .space 128
ticks: .word 0
.space 1024
boot_stack:
@@tests
== 予約した時刻は、いまより TICK だけ先
reg s2 1
reg s3 0
---
_start: li s0, 0x0200bff8
    li s1, 0x02004000
    call timer_next
    lw t0, 0(s0)
    lw t1, 0(s1)
    sub t1, t1, t0
    li t2, 1950
    li t3, 2001
    slt s2, t2, t1
    slt t4, t1, t3
    and s2, s2, t4
    lw s3, 4(s1)
    ebreak
trap_handler: ret
== 割り込みが繰り返し起きる
max 40000
mintraps 5
reg s5 5
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    call timer_next
    li t0, 0x80
    csrw mie, t0
    csrsi mstatus, 8
1:  la t0, ticks
    lw s5, 0(t0)
    li t1, 5
    blt s5, t1, 1b
    csrci mstatus, 8
    csrw mtvec, zero
    ebreak
trap_handler:
    addi sp, sp, -16
    sw ra, 12(sp)
    sw a0, 8(sp)
    la t0, ticks
    lw t1, 0(t0)
    addi t1, t1, 1
    sw t1, 0(t0)
    call timer_next
    lw a0, 8(sp)
    lw ra, 12(sp)
    addi sp, sp, 16
    ret
.bss
.align 4
ctx0: .space 128
ticks: .word 0
.space 512
bstk:
== 31本のレジスタが、割り込みの前後で変わらない
max 60000
reg s0 0
mintraps 1
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    li x1, 101
    li x3, 103
    li x4, 104
    li x5, 105
    li x6, 106
    li x7, 107
    li x8, 0
    li x9, 109
    li x10, 110
    li x11, 111
    li x12, 112
    li x13, 113
    li x14, 114
    li x15, 115
    li x16, 116
    li x17, 117
    li x18, 118
    li x19, 119
    li x20, 120
    li x21, 121
    li x22, 122
    li x23, 123
    li x24, 124
    li x25, 125
    li x26, 126
    li x27, 127
    li x28, 128
    li x29, 129
    li x30, 130
    li x31, 131
    ecall
    addi x1, x1, -101
    or x8, x8, x1
    addi x3, x3, -103
    or x8, x8, x3
    addi x4, x4, -104
    or x8, x8, x4
    addi x5, x5, -105
    or x8, x8, x5
    addi x6, x6, -106
    or x8, x8, x6
    addi x7, x7, -107
    or x8, x8, x7
    addi x9, x9, -109
    or x8, x8, x9
    addi x10, x10, -110
    or x8, x8, x10
    addi x11, x11, -111
    or x8, x8, x11
    addi x12, x12, -112
    or x8, x8, x12
    addi x13, x13, -113
    or x8, x8, x13
    addi x14, x14, -114
    or x8, x8, x14
    addi x15, x15, -115
    or x8, x8, x15
    addi x16, x16, -116
    or x8, x8, x16
    addi x17, x17, -117
    or x8, x8, x17
    addi x18, x18, -118
    or x8, x8, x18
    addi x19, x19, -119
    or x8, x8, x19
    addi x20, x20, -120
    or x8, x8, x20
    addi x21, x21, -121
    or x8, x8, x21
    addi x22, x22, -122
    or x8, x8, x22
    addi x23, x23, -123
    or x8, x8, x23
    addi x24, x24, -124
    or x8, x8, x24
    addi x25, x25, -125
    or x8, x8, x25
    addi x26, x26, -126
    or x8, x8, x26
    addi x27, x27, -127
    or x8, x8, x27
    addi x28, x28, -128
    or x8, x8, x28
    addi x29, x29, -129
    or x8, x8, x29
    addi x30, x30, -130
    or x8, x8, x30
    addi x31, x31, -131
    or x8, x8, x31
    la t0, bstk
    sub t0, t0, sp
    or x8, x8, t0
    csrw mtvec, zero
    ebreak
trap_handler:
    lw t0, 0(a0)
    addi t0, t0, 4
    sw t0, 0(a0)
    li x3, 9
    li x4, 9
    li x7, 9
    li x9, 9
    li x18, 9
    li x27, 9
    li x31, 9
    ret
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== mcause とコンテキストがハンドラに渡る
reg s0 11
reg s1 0
reg s2 1
max 5000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    li t0, 0
    ecall
trap_handler:
    mv s0, a1
    la t0, ctx0
    sub s1, a0, t0
    la t1, kstack_top
    sub t1, t1, sp
    sltiu s2, t1, 64
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== 別のコンテキストを返すと、そちらが動き出す
uart "AB"
max 20000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    la t0, ctx1
    la t1, taskb
    sw t1, 0(t0)
    li a0, 'A'
    call uart_putc
    ecall
    li a0, 'X'
    call uart_putc
    ebreak
taskb: li a0, 'B'
    call uart_putc
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
trap_handler:
    la a0, ctx1
    ret
.bss
.align 4
ctx0: .space 128
ctx1: .space 128
.space 512
bstk:
@@hint
元のt6は、いま `mscratch` の中にあります。`csrr t0, mscratch` で取り出して `sw t0, 124(t6)`。t0はもう保存してあるので、自由に使えます。
@@hint
`trap_return` は、`csrw mscratch, a0`、`lw t0, 0(a0)`、`csrw mepc, t0`、`mv t6, a0` で始めます。そのあと `lw x1, 4(t6)` から `lw x30, 120(t6)` まで。保存の行をコピーして `sw` を `lw` に変えれば作れます。
@@hint
いちばん最後が `lw t6, 124(t6)` です。t6を先に戻すと、残りのレジスタの場所がわからなくなります。
@@quiz
`mv t6, a0` のあと、x1から順に戻していきます。途中でa0（x10）も上書きされますが、問題ないのはなぜですか？
- [x] コンテキストの番地はt6に移してあり、もうa0を使わないから
- [ ] a0は戻り値用のレジスタなので、上書きされないから
- [ ] mretがa0を元に戻してくれるから
> 番地を持つレジスタだけを最後に残すのがコツです。最後の `lw t6, 124(t6)` は、番地を読んでから値を書くので、自分自身を上書きしても正しく動きます。
