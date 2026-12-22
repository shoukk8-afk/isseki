@@goal 1つのCPUで、複数のプログラムを同時に動かします。
@@body
音楽を聴きながら文章を書き、裏ではメールが届く。CPUのコアが1つしかなかった時代から、コンピュータはこれをしてきました。

種明かしは、前の2つのレッスンでほとんど済んでいます。`trap_handler` は、**再開するコンテキストの番地**を返します。割り込まれたのとは別のコンテキストを返せば、CPUは何も気づかずに、別のプログラムの続きを始めます。

{{w:sched}}

## プロセス表

動いているプログラムを**プロセス**と呼びます。OSはプロセスごとに、コンテキストと状態を持ちます。

```
procs:  [コンテキスト 128バイト][コンテキスト][コンテキスト][コンテキスト]
states: [1][1][0][0]        0 = 空き、1 = 実行できる
current: 0                  いま動いているプロセスの番号
```

## ラウンドロビン

次に動かすプロセスを選ぶのが**スケジューラ**です。いちばん素直な方法は、番号の順に回すこと。`current` の次から順に見て、最初に見つかった「実行できる」プロセスを選びます。1周して自分に戻ってきたら、自分を続けます。1つもなければ、することがないので、電源を切ります。

## プリエンプション

プロセスが交代するきっかけは3つあります。

- プロセスが `yield` で自分から譲る
- プロセスが `exit` で終わる
- **タイマー割り込み**が来て、強制的に交代させられる

3つめを**プリエンプション**と呼びます。これがないと、無限ループに入ったアプリが1つあるだけで、全体が固まります。1990年代のパソコンのOSには、アプリが自分から譲ることを前提にしたものがあり、アプリの不具合でしばしば全体が止まりました。

タイマーで交代させられたプログラムは、自分が止められたことに気づきません。レジスタもプログラムカウンタも元どおりだからです。

## 交代の間隔

このOSは2000命令ごとに交代します。実際のLinuxでは数ミリ秒です。短くすると反応がよくなりますが、交代の手間（レジスタの出し入れと、冷えたキャッシュ）の割合が増えます。長くすると効率は上がりますが、動きがかくつきます。
@@deep Linuxのスケジューラは、何を基準に選ぶか
順番に回すだけだと、たくさん計算するプロセスも、キー入力を待っているだけのプロセスも、同じ扱いになります。Linuxは、プロセスごとに「これまでに使ったCPU時間」を記録し、取り分に対して遅れているプロセスを優先します。2007年からのCFSは、使った時間がいちばん短いものを赤黒木から選びました。2023年のLinux 6.6からは、締め切りの早さも考えるEEVDFという方式に置き換わりました。

入力待ちのプロセスは、CPU時間をほとんど使っていないので、キーが押されるとすぐ順番が回ってきます。だから、裏で重い計算をしていても、文字入力は引っかかりません。
@@deep 競合状態という、いちばん厄介なバグ
2つのプロセスが同じ変数を `読む → 1足す → 書く` とき、読んだ直後に交代させられると、片方の足し算が消えます。1000万回に1回しか起きず、再現もしにくいバグです。

このカーネルでは、トラップの処理中は割り込みが禁止されているので、カーネルの変数は安全です。コアが複数あるCPUでは、それでも足りません。RISC-VのA拡張にある `amoadd.w`（読んで足して書くのを、分けられない1つの操作として行う）や `lr.w` / `sc.w` を使って、ロックを作ります。
@@task
`sched.s` を完成させてください。

1. `proc_create`: a0 = 入口、a1 = スタックの上端。空いている番号を探し、コンテキストのmepcとspを設定し、状態を1にして、番号を返す。空きがなければ−1
2. `schedule`: `current` の次から順に、実行できるプロセスを探す。見つかったら `current` を更新し、そのコンテキストの番地を返す
3. `trap_handler`: 原因によって分ける
   - タイマー割り込み（`0x80000007`）→ 次を予約して交代
   - ユーザーのecall（8）→ 番号7なら終了、8なら譲る、それ以外は `do_syscall`
   - それ以外 → そのプロセスを終了させて交代
@@use uart.s gpu.s trap.s syscall.s
@@code
.equ NPROC, 4

.text
# a0 = プロセス番号 -> a0 = コンテキストの番地。t0 だけを壊す
proc_ctx:
    slli a0, a0, 7            # 1つ 128 バイト
    la   t0, procs
    add  a0, a0, t0
    ret

# a0 = 入口, a1 = スタックの上端 -> a0 = プロセス番号（空きがなければ -1）
proc_create:
<<<
    # TODO: states を順に見て、0 のところを探す
    li   a0, -1
    ret
===
    la   t1, states
    li   t2, 0
1:  slli t3, t2, 2
    add  t3, t3, t1
    lw   t4, 0(t3)
    beqz t4, 2f
    addi t2, t2, 1
    li   t4, NPROC
    blt  t2, t4, 1b
    li   a0, -1
    ret
2:  li   t4, 1
    sw   t4, 0(t3)
    slli t3, t2, 7
    la   t4, procs
    add  t3, t3, t4
    sw   a0, 0(t3)
    sw   a1, 8(t3)
    mv   a0, t2
    ret
>>>

# -> a0 = 次に動かすプロセスのコンテキスト
schedule:
    la   t1, current
    lw   t2, 0(t1)
    li   t3, NPROC            # 調べる残りの回数
<<<
    # TODO: t2 を 1 進め（NPROC になったら 0 に戻す）、states[t2] が 1 なら選ぶ
    # TODO: NPROC 回調べても見つからなければ power_off へ
===
1:  addi t2, t2, 1
    li   t4, NPROC
    blt  t2, t4, 2f
    li   t2, 0
2:  slli t4, t2, 2
    la   t5, states
    add  t4, t4, t5
    lw   t4, 0(t4)
    li   t5, 1
    beq  t4, t5, 3f
    addi t3, t3, -1
    bnez t3, 1b
    j    power_off
3:  sw   t2, 0(t1)
    mv   a0, t2
    j    proc_ctx
>>>

power_off:
    li   t0, 0x100000
    li   t1, 0x5555
    sw   t1, 0(t0)
    j    .

# いまのプロセスを終わらせる
proc_exit:
    la   t0, current
    lw   t0, 0(t0)
    slli t0, t0, 2
    la   t1, states
    add  t0, t0, t1
    sw   zero, 0(t0)
    ret

# a0 = 割り込まれたコンテキスト, a1 = mcause -> a0 = 再開するコンテキスト
trap_handler:
    addi sp, sp, -16
    sw   ra, 12(sp)
<<<
    # TODO: 原因で分ける。ここでは何もせず戻る
===
    li   t0, 0x80000007
    beq  a1, t0, on_timer
    li   t0, 8
    bne  a1, t0, on_exit      # 知らない原因は、そのプロセスを終わらせる
    lw   t0, 68(a0)           # a7
    li   t1, 7
    beq  t0, t1, on_exit
    li   t1, 8
    beq  t0, t1, on_yield
    call do_syscall
    j    trap_done
on_timer:
    call timer_next
    call schedule
    j    trap_done
on_yield:
    lw   t0, 0(a0)
    addi t0, t0, 4
    sw   t0, 0(a0)
    call schedule
    j    trap_done
on_exit:
    call proc_exit
    call schedule
>>>
trap_done:
    lw   ra, 12(sp)
    addi sp, sp, 16
    ret

.bss
.align 4
procs:   .space 512           # NPROC × 128
states:  .space 16
current: .space 4
.text
@@driver
max 400000
---
# 3つのプロセスを同時に動かす。C は途中で自分から終わる
_start:
    la   sp, boot_stack
    la   a0, task_a
    la   a1, stack_a
    call proc_create
    la   a0, task_b
    la   a1, stack_b
    call proc_create
    la   a0, task_c
    la   a1, stack_c
    call proc_create
    li   a0, 0
    call proc_ctx
    mv   s0, a0
    call trap_init
    call timer_next
    li   t0, 0x80
    csrw mie, t0
    mv   a0, s0
    j    user_start
# ---- ユーザーモード ----
task_a: li s0, 'a'            # a と b は、譲ることを知らない
    j    chatter
task_b: li s0, 'b'
    j    chatter
task_c: li s0, 'c'
    li   s1, 4
    j    say
chatter:
    li   s1, 24
say:
    mv   a0, s0
    li   a7, 1
    ecall
    li   t0, 300              # 計算しているつもり
1:  addi t0, t0, -1
    bnez t0, 1b
    addi s1, s1, -1
    bnez s1, say
    li   a7, 7
    ecall
.bss
.align 4
.space 1024
boot_stack:
.space 512
stack_a:
.space 512
stack_b:
.space 512
stack_c:
@@tests
== proc_create は、空いている番号を順に使う
reg s0 0
reg s1 1
reg s2 3
reg s3 -1
word procs 0x1000
word procs+8 0x2000
word procs+128 0x1004
word procs+136 0x2010
word states 1
---
_start: la sp, bstk
    li a0, 0x1000
    li a1, 0x2000
    call proc_create
    mv s0, a0
    li a0, 0x1004
    li a1, 0x2010
    call proc_create
    mv s1, a0
    call proc_create
    call proc_create
    mv s2, a0
    call proc_create
    mv s3, a0
    ebreak
.bss
.align 4
.space 256
bstk:
== schedule は、実行できるものだけを順に選ぶ
reg s0 256
reg s1 0
reg s2 256
word current 2
---
_start: la sp, bstk
    la t0, states
    li t1, 1
    sw t1, 0(t0)
    sw t1, 8(t0)
    la s4, procs
    call schedule
    sub s0, a0, s4
    call schedule
    sub s1, a0, s4
    call schedule
    sub s2, a0, s4
    ebreak
.bss
.align 4
.space 256
bstk:
== 動けるのが1つなら、同じものを続ける
reg s0 384
reg s1 384
---
_start: la sp, bstk
    la t0, states
    li t1, 1
    sw t1, 12(t0)
    la s4, procs
    call schedule
    sub s0, a0, s4
    call schedule
    sub s1, a0, s4
    ebreak
.bss
.align 4
.space 256
bstk:
== yield で交互に動き、全員が終わると電源が切れる
uart "ABABAB"
exit 0
max 60000
---
_start: la sp, bstk
    la a0, ta
    la a1, sa
    call proc_create
    la a0, tb
    la a1, sb
    call proc_create
    li a0, 0
    call proc_ctx
    mv s0, a0
    call trap_init
    mv a0, s0
    j user_start
ta: li s0, 'A'
    j go
tb: li s0, 'B'
go: li s1, 3
1:  mv a0, s0
    li a7, 1
    ecall
    li a7, 8
    ecall
    addi s1, s1, -1
    bnez s1, 1b
    li a7, 7
    ecall
.bss
.align 4
.space 512
bstk: .space 256
sa: .space 256
sb:
== 譲らない無限ループがいても、ほかのプロセスが動く
contains "ok"
max 60000
nohalt
---
_start: la sp, bstk
    la a0, spin
    la a1, sa
    call proc_create
    la a0, good
    la a1, sb
    call proc_create
    li a0, 0
    call proc_ctx
    mv s0, a0
    call trap_init
    call timer_next
    li t0, 0x80
    csrw mie, t0
    mv a0, s0
    j user_start
spin: j spin
good: li a7, 1
    li a0, 'o'
    ecall
    li a0, 'k'
    ecall
    li a7, 7
    ecall
.bss
.align 4
.space 512
bstk: .space 256
sa: .space 256
sb:
== 違反したプロセスだけが終わり、ほかは続く
uart "ok"
exit 0
max 60000
---
_start: la sp, bstk
    la a0, evil
    la a1, sa
    call proc_create
    la a0, good
    la a1, sb
    call proc_create
    li a0, 0
    call proc_ctx
    mv s0, a0
    call trap_init
    mv a0, s0
    j user_start
evil: csrw mtvec, zero
    li a7, 1
    li a0, '!'
    ecall
good: li a7, 1
    li a0, 'o'
    ecall
    li a0, 'k'
    ecall
    li a7, 7
    ecall
.bss
.align 4
.space 512
bstk: .space 256
sa: .space 256
sb:
@@hint
`proc_create`: カウンタt2を0から回し、`states + t2×4` を読みます。0なら、そこに1を書き、`procs + t2×128` の0番地にa0（入口）、8番地にa1（スタック）を書きます。
@@hint
`schedule` のループは、「t2を1進める → NPROCなら0に戻す → states[t2]を見る → 1なら `current` に保存して `proc_ctx` へ → そうでなければt3を1減らして続ける」です。最後に自分自身も調べるので、NPROC回まわします。
@@hint
`trap_handler` では、`call do_syscall` や `call schedule` の戻り値（a0）が、そのまま自分の戻り値になります。`yield` のときは、交代する前にmepcを4進めるのを忘れないでください。
@@quiz
どのプロセスも入力待ちで、することがないとき、このOSのプロセスは `getc` と `yield` を繰り返し呼びます。本物のOSでは、こうしません。なぜですか？
- [ ] ほかのプロセスが動けないから
- [x] CPUが休めず、電池を無駄にするから
- [ ] 入力を取りこぼすから
> 本物のOSは、待っているプロセスに「待機中」の印をつけて順番から外し、キー割り込みが来たら戻します。動けるプロセスが1つもなければ、`wfi`（割り込みが来るまで休む命令）でCPUを眠らせます。
