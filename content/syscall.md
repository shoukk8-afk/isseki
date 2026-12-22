@@goal アプリを弱い権限で動かし、必要なことだけをOSに頼めるようにします。
@@body
トラップができたので、いよいよ**OSとアプリの境界線**を引きます。

アプリはユーザーモードで動かします。画面にもディスクにも、直接は触れません。必要なときは、OSに頼みます。その窓口がシステムコールです。

## 頼み方は、ecall

```asm
li   a7, 1        # 番号: 1 は「1文字表示する」
li   a0, 'A'      # 引数
ecall             # カーネルに飛ぶ。戻ると、結果が a0 に入っている
```

アプリから見ると、`ecall` は少し変わった関数呼び出しです。しかし、中では大きなことが起きています。権限がユーザーからマシンに上がり、カーネルが決めた**ただ1つの入口**へ飛びます。アプリが、カーネルの好きな場所へ飛ぶことはできません。窓口が1つだから、そこで頼みごとの中身を検査できます。

このカーネルのシステムコールは、次のとおりです。

| a7 | 名前 | すること |
|---|---|---|
| 1 | putc(c) | 1文字を表示する |
| 2 | getc() | 1文字を受け取る。なければ−1 |
| 3 | time() | 起動してからの時刻 |
| 4 | gpu_clear(色) | 画面を塗る |
| 5 | gpu_tri(色, 頂点0, 頂点1, 頂点2) | 三角形を描く |
| 6 | gpu_flush() | GPUに伝える |
| 7 | exit() | 終了する（次のレッスンで作る） |
| 8 | yield() | ほかのプログラムに譲る（次のレッスンで作る） |

{{w:syscallflow}}

## カーネル側の仕事

トラップハンドラは、引数を**コンテキストから**読みます。アプリのa7はコンテキストの68番目（4×17）、a0は40番目（4×10）にあります。結果は、コンテキストのa0の場所に書いておきます。アプリに戻るとき、`trap_return` がそれをレジスタに読み込みます。

忘れやすいのが、`mepc` を4進めることです。mepcには `ecall` 自身の番地が入っています。そのまま戻ると、また同じ `ecall` を実行し、永遠に繰り返します。

## ユーザーモードへ降りる

降りるための専用の命令はありません。「ユーザーモードから来たことにして、`mret` する」のが答えです。`mstatus` のMPPを0（ユーザー）、MPIEを1（戻ったら割り込みを許可）にして `trap_return` へ進めば、アプリの最初の命令から、弱い権限で始まります。

もう1つ、PMP（物理メモリ保護）の設定が必要です。RISC-Vでは、PMPで許可しない限り、ユーザーモードは**どのメモリも読めません**。初期状態が「全部禁止」なのは、設定を忘れたときに安全な側へ倒すためです。ここでは簡単にするため、全体を許可します。

```asm
li   t0, -1
csrw pmpaddr0, t0      # 範囲: 全体
li   t0, 0x1f          # 読み・書き・実行を許可（NAPOT 方式）
csrw pmpcfg0, t0
```
@@deep 1回のシステムコールは、いくらかかるか
関数呼び出しは数クロックで済みます。システムコールは、権限の切り替え、レジスタの保存、窓口での検査があるので、数百クロックほどかかります。1文字ごとにシステムコールを呼ぶ代わりに、ライブラリの側でためておき、まとめて頼むのはこのためです。C言語の `printf` が、改行やバッファがいっぱいになるまで表示を遅らせることがあるのも、この仕組みです。

2018年に見つかったMeltdownという脆弱性の対策では、カーネルに入るたびにページテーブルを切り替えるようになり、システムコールがさらに重くなりました。Linuxの `io_uring` は、前に作ったリングバッファをアプリとカーネルの間に置くことで、システムコールの回数そのものを減らします。
@@task
`syscall.s` を完成させてください。

1. `do_syscall`: a0にコンテキスト。mepcを4進め、a7の番号で処理を選び、結果をコンテキストのa0に書いて、**a0にコンテキストを返す**。知らない番号には−1を返す
2. `user_start`: a0にコンテキスト。PMPを開き、`mstatus` のMPPを0、MPIEを1にして `trap_return` へ飛ぶ

番号から処理を選ぶには、関数の番地の表 `syscall_table` を使います。`表 + 番号 × 4` から番地を読み、`jalr` で飛びます。呼ぶ前に、コンテキストのa0〜a3をレジスタに読み込んでください。
@@use uart.s gpu.s trap.s
@@code
.equ SYSCALLS, 7              # 0〜6 番が表にある

.text
# a0 = コンテキスト -> a0 = 同じコンテキスト
do_syscall:
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    mv   s0, a0
<<<
    # TODO: 0(s0) の mepc を 4 進める
    # TODO: t0 = 68(s0) の番号。SYSCALLS 以上なら bad_syscall へ（符号なしで比べる）
    # TODO: syscall_table から番地を読み、a0〜a3 を用意して jalr
===
    lw   t0, 0(s0)
    addi t0, t0, 4
    sw   t0, 0(s0)
    lw   t0, 68(s0)
    li   t1, SYSCALLS
    bgeu t0, t1, bad_syscall
    slli t0, t0, 2
    la   t1, syscall_table
    add  t0, t0, t1
    lw   t0, 0(t0)
    lw   a0, 40(s0)
    lw   a1, 44(s0)
    lw   a2, 48(s0)
    lw   a3, 52(s0)
    jalr t0
>>>
    j    syscall_done
bad_syscall:
    li   a0, -1
syscall_done:
<<<
    # TODO: 結果をコンテキストの a0 に書き、コンテキストを返す
===
    sw   a0, 40(s0)
    mv   a0, s0
>>>
    lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
    ret

sys_none:
    li   a0, -1
    ret
sys_time:
    li   t0, MTIME
    lw   a0, 0(t0)
    ret

.section .rodata
.align 2
syscall_table:
    .word sys_none, uart_putc, uart_getc, sys_time, gpu_clear, gpu_tri, gpu_flush
.text

# a0 = コンテキスト。ユーザーモードで動かし始める。戻ってこない
user_start:
<<<
    # TODO: pmpaddr0 と pmpcfg0
    # TODO: mstatus の MPP (0x1800) を下ろし、MPIE (0x80) を立てる
===
    li   t0, -1
    csrw pmpaddr0, t0
    li   t0, 0x1f
    csrw pmpcfg0, t0
    li   t0, 0x1800
    csrc mstatus, t0
    li   t0, 0x80
    csrs mstatus, t0
>>>
    j    trap_return
@@driver
input "q"
max 200000
---
_start:
    la   sp, boot_stack
    call gpu_init
    la   a0, ctx0
    call trap_init
    la   a0, ctx0             # 最初のコンテキスト: アプリの入口とスタック
    la   t0, app
    sw   t0, 0(a0)
    la   t0, app_stack
    sw   t0, 8(a0)
    j    user_start
trap_handler:
    li   t0, 8                # ユーザーモードの ecall
    beq  a1, t0, do_syscall
    la   a0, died             # それ以外は、アプリの違反
    csrr s0, mcause
    call uart_puts
    mv   a0, s0
    call uart_hex
    li   a0, 10
    call uart_putc
    li   t0, 0x100000
    li   t1, 0x5555
    sw   t1, 0(t0)
# ---- ここから下は、ユーザーモードで動くアプリ ----
app:
    la   s0, hello
1:  lbu  a0, 0(s0)
    beqz a0, 2f
    li   a7, 1
    ecall
    addi s0, s0, 1
    j    1b
2:  li   a7, 2                # getc
    ecall
    li   a7, 1
    ecall
    li   a0, 10
    ecall
    csrr a0, mstatus          # 特権命令。ここで捕まる
    li   a7, 1
    ecall
.data
hello: .asciz "I am a user program. key="
died:  .asciz "app killed. mcause=0x"
.bss
.align 4
ctx0: .space 128
.space 1024
boot_stack:
.space 1024
app_stack:
@@tests
== putc で文字を出し、続きに戻る
uart "Hi"
max 20000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    la a0, ctx0
    la t0, app
    sw t0, 0(a0)
    j user_start
trap_handler:
    li t0, 8
    bne a1, t0, 1f
    j do_syscall
1:  li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
app: li a7, 1
    li a0, 'H'
    ecall
    li a0, 'i'
    ecall
    ebreak
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== getc の結果が a0 に入り、ほかのレジスタは変わらない
input "x"
reg s2 120
reg s3 -1
reg s4 55
max 20000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    la a0, ctx0
    la t0, app
    sw t0, 0(a0)
    j user_start
trap_handler:
    li t0, 8
    beq a1, t0, do_syscall
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
app: li s4, 55
    li a7, 2
    ecall
    mv s2, a0
    ecall
    mv s3, a0
    ebreak
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== 知らない番号には -1 を返す
reg s2 -1
reg s3 -1
max 20000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    la a0, ctx0
    la t0, app
    sw t0, 0(a0)
    j user_start
trap_handler:
    li t0, 8
    beq a1, t0, do_syscall
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
app: li a7, 99
    li a0, 5
    ecall
    mv s2, a0
    li a7, -3
    li a0, 5
    ecall
    mv s3, a0
    ebreak
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== 引数4つの gpu_tri が画面に届く
fb 20 12 0xffcc00
max 60000
---
_start: la sp, bstk
    call gpu_init
    la a0, ctx0
    call trap_init
    la a0, ctx0
    la t0, app
    sw t0, 0(a0)
    j user_start
trap_handler:
    li t0, 8
    beq a1, t0, do_syscall
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
app: li a7, 5
    li a0, 0xffcc00
    li a1, 0x00050005
    li a2, 0x00050050
    li a3, 0x00500005
    ecall
    li a7, 6
    ecall
    ebreak
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
== アプリは本当にユーザーモードで動いている
reg s1 2
max 20000
---
_start: la sp, bstk
    la a0, ctx0
    call trap_init
    la a0, ctx0
    la t0, app
    sw t0, 0(a0)
    j user_start
trap_handler:
    mv s1, a1
    li t0, 0x100000
    li t1, 0x5555
    sw t1, 0(t0)
app: csrw mscratch, zero
    ebreak
.bss
.align 4
ctx0: .space 128
.space 512
bstk:
@@hint
番号の検査は `bgeu t0, t1, bad_syscall`（t1 = SYSCALLS）です。符号なしで比べると、負の番号も「とても大きな数」になり、1回の比較で両方を弾けます。
@@hint
表から番地を読むのは、`slli t0, t0, 2`、`la t1, syscall_table`、`add t0, t0, t1`、`lw t0, 0(t0)`。そのあと `lw a0, 40(s0)` から `lw a3, 52(s0)` で引数を用意し、`jalr t0`。
@@hint
`user_start` では、`csrc mstatus, t0`（t0 = 0x1800）でMPPを0にし、`csrs mstatus, t0`（t0 = 0x80）でMPIEを立てます。
@@quiz
アプリが、システムコールの引数として「カーネルの中の番地」を渡してきました。OSが確かめずにそこへ書き込むと、どうなりますか？
- [ ] ユーザーモードなので、CPUが止めてくれる
- [x] カーネルは強い権限で動いているので、書けてしまい、カーネルが壊れる
- [ ] ecallがエラーを返す
> 書き込みをするのはカーネル自身なので、ハードウェアは止めません。渡された番地がアプリのものかを、カーネルが必ず検査します。この検査漏れは、典型的な脆弱性です。
