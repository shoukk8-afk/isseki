@@goal 関数が関数を呼べるようにします。スタックと、レジスタの使い方の約束を身につけます。
@@body
`call f` は、帰ってくる番地をraレジスタに入れてから、fへ飛びます。`ret` は、raの番地へ飛びます。1回だけの呼び出しなら、これで足ります。

ところが、fの中で別の関数を呼ぶと、**raが上書きされます**。元の帰り先を忘れてしまい、二度と戻れません。レジスタの値を一時的に避けておく場所が必要です。それがスタックです。

## スタックは、下に向かって伸びるメモ帳

spレジスタが、メモ帳の先頭を指しています。場所を取るときはspを減らし、返すときは増やします。

```asm
f:
    addi sp, sp, -16    # 16バイト確保
    sw   ra, 12(sp)     # 帰り先をメモ
    sw   s0, 8(sp)      # s0 の元の値もメモ
    ...
    lw   s0, 8(sp)      # 元に戻す
    lw   ra, 12(sp)
    addi sp, sp, 16     # 返す
    ret
```

{{w:stack}}

確保する量は、必ず16の倍数にする約束です。

## 誰がレジスタを守るのか

32本のレジスタを、すべての関数が共有しています。勝手に書き換えると、呼び出し元が困ります。そこで、どちらの責任で値を守るかが決まっています。

| 種類 | レジスタ | 関数を呼んだあと |
|---|---|---|
| 呼び出し元が守る | t0〜t6、a0〜a7、ra | 値が壊れていると考える |
| 呼ばれた側が守る | s0〜s11、sp | 元のまま残っている |

関数呼び出しのあとも使う値は、sレジスタに入れます。その代わり、sレジスタを使う関数は、**最初に元の値を保存し、最後に戻す**義務があります。

この約束は「呼び出し規約（ABI）」と呼ばれます。CPUが強制するものではなく、人間どうしの取り決めです。別々の人が別々のコンパイラで作った関数がつながるのは、全員がこれを守っているからです。

## 再帰は、特別なことではない

自分自身を呼ぶ関数も、毎回新しいスタックの場所を取るので、前の回の値と混ざりません。再帰が深すぎると、スタックが他の領域までぶつかります。これがスタックオーバーフローです。
@@deep スタックを壊す攻撃
帰り先の番地がデータと同じメモリに置かれている、という作りには弱点があります。ローカル変数の配列から、はみ出して書き込むと、同じスタックにある帰り先を書き換えられます。`ret` した瞬間に、攻撃者の選んだ場所へ飛んでしまいます。

対策として、帰り先の手前に秘密の値を置いて壊れていないか確かめる（スタックカナリア）、スタック上のデータを命令として実行できなくする（NXビット）、帰り先だけを別の保護された場所にも控える（シャドウスタック）といった方法が使われています。
@@task
2つの再帰関数を、呼び出し規約を守って書いてください。

1. `fact`: a0の階乗を返す。`fact(0) = 1`、`fact(n) = n × fact(n−1)`。掛け算は `mul a0, a0, s0` が使えます（M拡張）
2. `fib`: `fib(0) = 0`、`fib(1) = 1`、`fib(n) = fib(n−1) + fib(n−2)`

テストは答えのほかに、spとs0〜s1が元どおりかも調べます。
@@code
# a0 = n -> a0 = n!
fact:
<<<
    # TODO
    li   a0, 1
    ret
===
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    mv   s0, a0             # n は呼び出しのあとも使う
    li   a0, 1
    beqz s0, fact_end       # fact(0) = 1
    addi a0, s0, -1
    call fact               # a0 = fact(n-1)
    mul  a0, a0, s0
fact_end:
    lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
    ret
>>>

# a0 = n -> a0 = fib(n)
fib:
<<<
    # TODO: fib(n-1) の答えも、fib(n-2) を呼ぶ間、残しておく必要がある
    ret
===
    li   t0, 2
    blt  a0, t0, fib_small  # n < 2 なら答えは n
    addi sp, sp, -16
    sw   ra, 12(sp)
    sw   s0, 8(sp)
    sw   s1, 4(sp)
    mv   s0, a0
    addi a0, s0, -1
    call fib
    mv   s1, a0             # s1 = fib(n-1)
    addi a0, s0, -2
    call fib
    add  a0, a0, s1
    lw   s1, 4(sp)
    lw   s0, 8(sp)
    lw   ra, 12(sp)
    addi sp, sp, 16
fib_small:
    ret
>>>
@@driver
_start:
    li   s0, 0
next:
    mv   a0, s0
    call fib
    li   a7, 1
    ecall
    li   a0, ' '
    li   a7, 11
    ecall
    addi s0, s0, 1
    li   t0, 15
    blt  s0, t0, next
    li   a0, 10
    li   a7, 11
    ecall
    li   a0, 10
    call fact
    li   a7, 1
    ecall
    li   a7, 93
    ecall
@@tests
== fact(5) = 120
reg a0 120
---
_start: li a0,5
    call fact
    ebreak
== fact(0) = 1
reg a0 1
---
_start: li a0,0
    call fact
    ebreak
== fact(12) = 479001600
reg a0 479001600
---
_start: li a0,12
    call fact
    ebreak
== fact のあと sp と s0, s1 が元どおり
reg s0 111
reg s1 222
reg s11 0
---
_start: li s0,111
    li s1,222
    mv s10,sp
    li a0,6
    call fact
    sub s11,sp,s10
    li t0,720
    beq a0,t0,1f
    li s11,-1
1:  ebreak
== fib(10) = 55
reg a0 55
---
_start: li a0,10
    call fib
    ebreak
== fib(1) = 1
reg a0 1
---
_start: li a0,1
    call fib
    ebreak
== fib(20) のあと sp と s0, s1 が元どおり
reg a0 6765
reg s0 111
reg s1 222
reg s11 0
---
_start: li s0,111
    li s1,222
    mv s10,sp
    li a0,20
    call fib
    sub s11,sp,s10
    ebreak
@@hint
`fact` の形: ①spを16減らす ②raとs0を保存 ③`mv s0, a0` ④s0が0なら1を返す準備をして⑦へ ⑤`addi a0, s0, -1` と `call fact` ⑥`mul a0, a0, s0` ⑦raとs0を戻し、spを16増やして `ret`。
@@hint
`fib` では、`fib(n-1)` の答えをs1に移してから `fib(n-2)` を呼びます。s1も保存と復元が必要です。
@@quiz
関数fの中でt0に大事な値を入れ、別の関数gを呼びました。gから戻ったあと、t0をそのまま使ってよいですか？
- [ ] よい。呼ばれた側が戻してくれる
- [x] だめ。t0はgが自由に壊してよいことになっている
- [ ] gがt0を使っているときだけ、CPUが警告してくれる
> t0〜t6は「一時的」（temporary）の名のとおり、呼び出し元が守る側です。残したい値はsレジスタに入れるか、スタックに保存します。
