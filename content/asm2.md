@@goal メモリの読み書きと条件分岐を使って、配列と文字列を扱います。
@@body
レジスタは32本しかありません。大きなデータはメモリに置き、必要なときにレジスタへ運んで計算し、また戻します。計算命令は決してメモリを直接触りません。これを「ロード・ストア方式」と言います。

## 読む、書く

```asm
lw  t0, 0(a0)     # t0 = メモリ[a0 + 0] の4バイト
lw  t1, 8(a0)     # t1 = メモリ[a0 + 8] の4バイト
sw  t0, 4(a0)     # メモリ[a0 + 4] = t0
lbu t2, 0(a1)     # 1バイト読み、上は0で埋める
sb  t2, 0(a2)     # 下の1バイトだけ書く
```

`8(a0)` は「a0の番地から8バイト先」という意味です。32ビット整数の配列なら、0番目は `0(a0)`、1番目は `4(a0)`、2番目は `8(a0)` です。**1つ進むごとに4を足す**ことを忘れないでください。C言語の `p[i]` は、この計算をコンパイラが代わりにしているだけです。

## 分岐：条件が合えば、別の場所へ飛ぶ

CPUはふつう、次の番地の命令へ進みます。分岐命令は、条件が成り立ったときだけ、ラベルを付けた場所へ飛びます。

| 命令 | 意味 |
|---|---|
| `beq a, b, L` | a == b ならLへ |
| `bne a, b, L` | a != b ならLへ |
| `blt a, b, L` | a < b ならLへ（符号付き） |
| `bge a, b, L` | a >= b ならLへ（符号付き） |
| `beqz a, L` / `bnez a, L` | aが0なら / 0でないなら |
| `j L` | 無条件にLへ |

`if` も `while` も `for` も、CPUにとってはすべてこの分岐です。

## 繰り返しの型

1からnまで足すループは、次のようになります。

```asm
    li   t0, 0          # 合計
    li   t1, 1          # i = 1
loop:
    bgt  t1, a0, done   # i > n なら抜ける
    add  t0, t0, t1     # 合計 += i
    addi t1, t1, 1      # i++
    j    loop
done:
    mv   a0, t0
    ret
```

条件を**先頭で調べている**点に注目してください。nが0のとき、本体を1回も通らずに済みます。配列の長さが0のときに壊れるプログラムは、この確認を忘れたものです。

## 文字列は「0で終わるバイトの並び」

C言語の文字列は、文字コードを1バイトずつ並べ、最後に0を置いたものです。長さはどこにも書かれていません。終わりを知るには、0が出るまで読み進めるしかありません。0を書き忘れたり、用意した場所より長く書き込んだりすると、隣のデータを壊します。これがバッファオーバーフローで、いまもセキュリティ事故の大きな原因です。
@@deep 分岐の飛び先は「相対距離」
`beq` の中に入っているのは、飛び先の番地そのものではなく、**いまの命令からの距離**です。12ビットで2バイト単位なので、±4KiBまで届きます。`jal` は20ビットなので±1MiBです。

距離で書いてあると、プログラム全体をメモリの別の場所に置いても、そのまま動きます。これを位置独立コードと呼びます。ライブラリを毎回違う番地に読み込んで攻撃を難しくする仕組み（ASLR）は、この性質を利用しています。
@@task
3つの関数を完成させてください。

1. `sum`: a0に配列の番地、a1に個数。32ビット整数の合計をa0に返す
2. `max`: 同じ引数で、いちばん大きい値をa0に返す（符号付き。個数は1以上）
3. `strlen`: a0に文字列の番地。最後の0を含まない長さをa0に返す
@@code
# a0 = 配列, a1 = 個数 -> a0 = 合計
sum:
    li   t0, 0              # 合計
<<<
    # TODO: 繰り返し。1つ読むたびに a0 を 4 進め、a1 を 1 減らす
===
1:  blez a1, 2f
    lw   t1, 0(a0)
    add  t0, t0, t1
    addi a0, a0, 4
    addi a1, a1, -1
    j    1b
2:
>>>
    mv   a0, t0
    ret

# a0 = 配列, a1 = 個数 (1以上) -> a0 = 最大値
max:
    lw   t0, 0(a0)          # とりあえず最初の値を最大とする
<<<
    # TODO
===
max_next:
    addi a1, a1, -1
    blez a1, max_done
    addi a0, a0, 4
    lw   t1, 0(a0)
    ble  t1, t0, max_next
    mv   t0, t1
    j    max_next
max_done:
>>>
    mv   a0, t0
    ret

# a0 = 文字列 -> a0 = 長さ
strlen:
    li   t0, 0
<<<
    # TODO: lbu で1バイトずつ読み、0 なら終わり
===
len_next:
    lbu  t1, 0(a0)
    beqz t1, len_done
    addi t0, t0, 1
    addi a0, a0, 1
    j    len_next
len_done:
>>>
    mv   a0, t0
    ret
@@driver
_start:
    la   a0, nums
    li   a1, 6
    call sum
    li   a7, 1
    ecall
    li   a0, 10
    li   a7, 11
    ecall
    la   a0, nums
    li   a1, 6
    call max
    li   a7, 1
    ecall
    li   a0, 10
    li   a7, 11
    ecall
    la   a0, text
    call strlen
    li   a7, 1
    ecall
    li   a7, 93
    ecall
.data
nums: .word 31, -41, 59, 26, -5, 35
text: .asciz "Hello, RISC-V!"
@@tests
== 6個の合計は105
reg a0 105
---
_start: la a0, nums
    li a1, 6
    call sum
    ebreak
.data
nums: .word 31, -41, 59, 26, -5, 35
== 0個の合計は0
reg a0 0
---
_start: la a0, nums
    li a1, 0
    call sum
    ebreak
.data
nums: .word 999, 999
== 最大値は59
reg a0 59
---
_start: la a0, nums
    li a1, 6
    call max
    ebreak
.data
nums: .word 31, -41, 59, 26, -5, 35, 999
== 全部が負のときの最大値は-2
reg a0 -2
---
_start: la a0, nums
    li a1, 4
    call max
    ebreak
.data
nums: .word -9, -7, -2, -30
== 1個だけの最大値
reg a0 -77
---
_start: la a0, nums
    li a1, 1
    call max
    ebreak
.data
nums: .word -77, 5
== 文字列の長さは14
reg a0 14
---
_start: la a0, s
    call strlen
    ebreak
.data
s: .asciz "Hello, RISC-V!"
== 空の文字列の長さは0
reg a0 0
---
_start: la a0, s
    call strlen
    ebreak
.data
s: .byte 0, 65, 66, 0
@@hint
`sum` のループの骨組みは次のとおりです。先頭で `blez a1, 終わり`、本体で `lw t1, 0(a0)` と `add t0, t0, t1`、最後に `addi a0, a0, 4`、`addi a1, a1, -1`、`j 先頭`。
@@hint
`max` は、読んだ値が `t0` 以下なら何もしないで次へ進みます。`ble t1, t0, 次` で更新を飛び越えてください。
@@hint
ラベルの名前は、ファイル全体で重ならないようにします。`1:` のような数字のラベルは何度でも使えて、`1b` は「前にある1」、`2f` は「先にある2」を指します。
@@quiz
32ビット整数の配列の先頭番地がa0に入っています。`a[i]`（iはa1）を読むには、番地をどう計算しますか？
- [ ] a0 + a1
- [x] a0 + a1 × 4
- [ ] a0 × 4 + a1
> 番地はバイト単位、整数は4バイトなので、番号を4倍します。`slli t0, a1, 2`、`add t0, a0, t0`、`lw t0, 0(t0)` の3命令です。
