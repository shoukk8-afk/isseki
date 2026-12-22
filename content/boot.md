@@goal OSもライブラリもない裸のマシンで、電源投入の直後から文字を出します。
@@body
ここまでのアセンブリの課題では、`ecall` を呼ぶと文字が表示されました。あれは、練習用の環境が代わりに表示してくれていたのです。ここからは、誰も助けてくれません。**OSを作る側**に回ります。

## 電源が入った瞬間

電源が入ると、CPUは決められた番地から、いきなり命令を読み始めます。その時点で用意されているものは、ほとんどありません。

- レジスタの中身は、でたらめ
- スタックもない（spがどこも指していない）
- `printf` もない

だから、最初の仕事は決まっています。**spにメモリの空いている場所を入れること**です。これをしないと、`call` を使う関数が1つも書けません。

```asm
_start:
    la   sp, stack_top
    call main
```

このマシンのRAMは、`0x80000000` から始まります。プログラムも、その先頭に置かれます。

## 文字を出す装置、UART

Verilogで作ったUARTの送信回路を覚えていますか。CPUから見ると、UARTは特別な番地です。

| 番地 | 読み書き | 意味 |
|---|---|---|
| 0x10000000 | 書く | 送る文字 |
| 0x10000000 | 読む | 受け取った文字 |
| 0x10000005 | 読む | 状態。5ビット目（0x20）が1なら送信できる。0ビット目が1なら、文字が届いている |

UARTは、CPUに比べてとても遅い装置です。115200bpsでは1文字に約87マイクロ秒かかり、その間にCPUは何万命令も実行できます。前の文字を送り終える前に次を書くと、文字が失われます。そこで、**送信できるようになるまで状態を読み続けて待ちます**。これをポーリング（ビジーウェイト）と呼びます。

```
待つ: 状態を読む
      0x20 のビットが0なら、待つ に戻る
      文字を書く
```

## 本物と同じ番地

この番地の割り当ては、QEMUという仮想マシンの `virt` というボードに合わせてあります。この部で書くカーネルのコードは、QEMUの中のRISC-Vマシンでも動きます。手元のパソコンで試す方法は、最後のレッスンで紹介します。
@@deep BIOSとブートローダ
パソコンのCPUが最初に読むのは、マザーボードの上のROMに入った、UEFI（以前はBIOS）というプログラムです。メモリや画面を使えるようにしてから、ディスクの決められた場所にあるブートローダを読み込みます。ブートローダがカーネルをメモリに置いて、そこへ飛びます。

RISC-Vのボードでも、ROMの中の小さなプログラム、OpenSBI、U-Boot、Linuxカーネル、と順に引き継いでいくのが一般的です。1段ごとに、少しずつ使える機能が増えていきます。
@@task
`uart.s` に、カーネルが使う4つの関数を書いてください。

1. `uart_putc`: a0の1文字を送る。送信できるまで待つ
2. `uart_getc`: 届いている文字をa0に返す。**届いていなければ、待たずに−1を返す**
3. `uart_puts`: a0の番地から、0が出るまで1文字ずつ送る。中で `uart_putc` を呼ぶので、raとs0の保存が必要
4. `uart_hex`: a0を、8桁の16進数で送る（上の桁から）

16進数の1桁は、10未満なら `'0'` を、10以上なら `'a' - 10` を足せば文字になります。
@@code
.equ UART, 0x10000000

.text
uart_putc:
    li   t0, UART
<<<
    # TODO: 5(t0) を lbu で読み、0x20 のビットが立つまで待つ
    # TODO: sb で a0 を書く
===
1:  lbu  t1, 5(t0)
    andi t1, t1, 0x20
    beqz t1, 1b
    sb   a0, 0(t0)
>>>
    ret

# 文字があれば a0 に、なければ -1
uart_getc:
    li   t0, UART
<<<
    li   a0, -1   # TODO
===
    lbu  t1, 5(t0)
    andi t1, t1, 1
    li   a0, -1
    beqz t1, 1f
    lbu  a0, 0(t0)
1:
>>>
    ret

# a0 = 0 で終わる文字列
uart_puts:
<<<
    # TODO: ra と s0 を保存し、1文字ずつ uart_putc を呼ぶ
===
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    mv   s0, a0
1:  lbu  a0, 0(s0)
    beqz a0, 2f
    call uart_putc
    addi s0, s0, 1
    j    1b
2:  lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
>>>
    ret

# a0 を8桁の16進数で
uart_hex:
<<<
    # TODO: 28, 24, ..., 0 だけ右にずらして、下の4ビットを文字にする
===
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    sw   s1, 4(sp)
    mv   s0, a0
    li   s1, 28
1:  srl  a0, s0, s1
    andi a0, a0, 15
    li   t0, 10
    blt  a0, t0, 2f
    addi a0, a0, 'a'-10-'0'
2:  addi a0, a0, '0'
    call uart_putc
    addi s1, s1, -4
    bgez s1, 1b
    lw   s1, 4(sp)
    lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
>>>
    ret
@@driver
input "Z"
---
_start:
    la   sp, boot_stack
    la   a0, hello
    call uart_puts
    la   a0, _start
    call uart_hex
    li   a0, 10
    call uart_putc
    la   a0, got
    call uart_puts
    call uart_getc
    call uart_putc
    li   a0, 10
    call uart_putc
    li   t0, 0x100000        # 電源を切る装置
    li   t1, 0x5555
    sw   t1, 0(t0)
    j    .
.data
hello: .asciz "Hello from bare metal!\nkernel at 0x"
got:   .asciz "input: "
.bss
.align 4
.space 1024
boot_stack:
@@tests
== 1文字を送る
uart "A"
---
_start: li a0, 'A'
    call uart_putc
    ebreak
== 文字列を送る
uart "Hello\n"
reg s0 77
reg s11 0
---
_start: li s0, 77
    mv s10, sp
    la a0, m
    call uart_puts
    sub s11, sp, s10
    ebreak
.data
m: .asciz "Hello\n"
== 空の文字列
uart "."
---
_start: la a0, m
    call uart_puts
    li a0, '.'
    call uart_putc
    ebreak
.data
m: .byte 0, 65
== 16進数
uart "8000beef 00000000 1234567a"
---
_start: li a0, 0x8000beef
    call uart_hex
    li a0, ' '
    call uart_putc
    li a0, 0
    call uart_hex
    li a0, ' '
    call uart_putc
    li a0, 0x1234567a
    call uart_hex
    ebreak
== 届いた文字を順に読む
input "ok"
reg s1 111
reg s2 107
reg s3 -1
---
_start: call uart_getc
    mv s1, a0
    call uart_getc
    mv s2, a0
    call uart_getc
    mv s3, a0
    ebreak
@@hint
送信待ちは3命令のループです。`1: lbu t1, 5(t0)`、`andi t1, t1, 0x20`、`beqz t1, 1b`。
@@hint
`uart_puts` では、いまの場所をs0に入れます。t0やa0は `uart_putc` に壊されるからです。
@@hint
`uart_hex` は、s1を28から始めて4ずつ減らします。`srl a0, s0, s1` のあと `andi a0, a0, 15` で、1桁が取れます。`bgez s1, 1b` で、0の桁まで繰り返します。
@@quiz
`uart_putc` で状態の確認を省いても、このページのシミュレータでは正しく表示されます。実機では何が起きますか？
- [ ] 同じように、正しく表示される
- [x] 前の文字を送り終える前に上書きして、文字が抜ける
- [ ] CPUが壊れる
> シミュレータの装置は一瞬で送り終わりますが、本物には時間がかかります。「シミュレータで動いた」と「実機で動く」の差は、こういうところに出ます。
