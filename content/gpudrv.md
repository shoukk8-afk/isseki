@@goal CPUからGPUに仕事を頼む、デバイスドライバをアセンブリで書きます。
@@body
GPUは、CPUとは別の装置です。CPUは、三角形を自分で塗る代わりに「この三角形を塗って」と頼みます。頼むためのソフトウェアが、デバイスドライバです。

## 番地に書くと、装置が動く

CPUにできるのは、番地を指定した読み書きだけです。そこで、特別な番地を装置につなぎます。その番地に書くと、メモリに値が残る代わりに装置が反応します。これを**メモリマップドI/O**と呼びます。

このマシンのGPUは、次の番地につながっています。

| 番地 | 名前 | 意味 |
|---|---|---|
| 0x30000000 | BASE | コマンドを置くメモリの先頭 |
| 0x30000004 | SIZE | コマンドを何個まで置けるか |
| 0x30000008 | HEAD | GPUが次に処理する番号（読むだけ） |
| 0x3000000C | TAIL | CPUが次に書く番号（書くと、GPUが動き出す） |

## リングバッファで頼む

1つ頼むたびに、終わるのを待っていたら、両方が遅くなります。そこで、メモリに**輪のようにつながった待ち行列**を作ります。

{{w:ring}}

- CPUは、TAILの場所にコマンドを書き、TAILを1つ進める
- GPUは、HEADの場所から読んで処理し、HEADを1つ進める
- 端まで行ったら、0番に戻る

HEADとTAILが同じなら空。TAILの**次**がHEADなら満杯です。1つ分は、空と満杯を区別するために、いつも空けておきます。

CPUはコマンドをためておき、TAILレジスタに書いて知らせます。この一押しを、呼び鈴になぞらえて「ドアベル」と呼びます。NVMeのSSDも、ネットワークカードも、本物のGPUも、ほとんど同じ仕組みで動いています。

## コマンドの形

1つのコマンドは、4ワード（16バイト）です。

| ワード | 三角形 | 全体を塗る |
|---|---|---|
| 0 | `0x02RRGGBB` | `0x01RRGGBB` |
| 1 | 頂点0 | 0 |
| 2 | 頂点1 | 0 |
| 3 | 頂点2 | 0 |

頂点は、上16ビットにy、下16ビットにxを入れた1ワードです。
@@deep 順番が入れ替わる、という罠
CPUは、速くするために、書き込みの順番を入れ替えることがあります。もし、コマンドの中身より先にTAILの更新がGPUに届いたら、GPUは書きかけのコマンドを読んでしまいます。本物のドライバは、間にメモリバリア（RISC-Vなら `fence` 命令）を置いて、「ここより前の書き込みを、必ず先に見せる」ことを保証します。このマシンは順番を変えないのでなくても動きますが、作法として、ドアベルの前に `fence` を置きましょう。

このGPUの番地と命令の形は、このコース独自のものです。メモリマップのほかの部分は、QEMUの `virt` という仮想マシンに合わせてあります。
@@task
`gpu.s` を完成させてください。`ring`（コマンドを置く場所、8個分）と `ring_tail`（CPU側で覚えておくTAIL）は、用意してあります。

1. `gpu_init`: BASEに `ring` の番地、SIZEに8を書く
2. `gpu_submit`: a0〜a3の4ワードを、TAILの場所に書いて、`ring_tail` を進める。**満杯なら**、先に `gpu_flush` と同じようにドアベルを鳴らし、空くまで待つ。`gpu_submit` 自身は、普段はドアベルを鳴らさない
3. `gpu_flush`: ドアベルを鳴らす（TAILレジスタに `ring_tail` を書く）
4. `gpu_clear`: a0の色で全体を塗るコマンドを出す
5. `gpu_tri`: a0が色、a1〜a3が頂点の三角形

「実行」すると、右の画面に絵が出ます。
@@code
.equ GPU, 0x30000000
.equ RING_SIZE, 8

.text
gpu_init:
    li   t0, GPU
<<<
    # TODO: 0(t0) に ring の番地、4(t0) に RING_SIZE
===
    la   t1, ring
    sw   t1, 0(t0)
    li   t1, RING_SIZE
    sw   t1, 4(t0)
>>>
    ret

# a0〜a3 = コマンドの4ワード
gpu_submit:
    li   t0, GPU
    la   t1, ring_tail
    lw   t2, 0(t1)            # t2 = いまの TAIL
<<<
    # TODO: t3 = 次の TAIL（8 になったら 0 に戻す）
    # TODO: t3 が HEAD（8(t0) を読む）と同じなら満杯。12(t0) に t2 を書いて、変わるまで待つ
    # TODO: ring + t2 * 16 に a0〜a3 を書く
    # TODO: ring_tail に t3 を書く
===
    addi t3, t2, 1
    andi t3, t3, RING_SIZE-1  # 8 は2の累乗なので、and で 0 に戻せる
gpu_wait:
    lw   t4, 8(t0)            # HEAD
    bne  t3, t4, gpu_room
    fence
    sw   t2, 12(t0)           # 満杯。ドアベルを鳴らして待つ
    j    gpu_wait
gpu_room:
    la   t4, ring
    slli t5, t2, 4
    add  t4, t4, t5
    sw   a0, 0(t4)
    sw   a1, 4(t4)
    sw   a2, 8(t4)
    sw   a3, 12(t4)
    sw   t3, 0(t1)
>>>
    ret

gpu_flush:
<<<
    # TODO
===
    li   t0, GPU
    la   t1, ring_tail
    lw   t2, 0(t1)
    fence
    sw   t2, 12(t0)
>>>
    ret

# a0 = 0xRRGGBB
gpu_clear:
<<<
    # TODO: a0 の上に 0x01 を付け、a1〜a3 は 0 にして gpu_submit へ
    ret
===
    li   t0, 0x01000000
    or   a0, a0, t0
    li   a1, 0
    li   a2, 0
    li   a3, 0
    j    gpu_submit           # gpu_submit の ret で、呼び出し元に直接帰る
>>>

# a0 = 0xRRGGBB, a1〜a3 = 頂点 (y << 16 | x)
gpu_tri:
<<<
    # TODO
    ret
===
    li   t0, 0x02000000
    or   a0, a0, t0
    j    gpu_submit
>>>

.data
.align 4
ring:      .space 128         # 8個 × 16バイト
ring_tail: .word 0
.text
@@driver
_start:
    call gpu_init
    li   a0, 0x004858
    call gpu_clear
    li   s0, 0                # 24個の三角形を並べる
draw:
    li   t0, 8
    remu t1, s0, t0           # 列
    divu t2, s0, t0           # 行
    slli t1, t1, 4            # x = 列 * 16
    li   t3, 32
    mul  t2, t2, t3           # y = 行 * 32
    slli t2, t2, 16
    or   s1, t1, t2           # 左上の頂点
    li   t0, 0x001c000f       # (15, 28)
    add  a2, s1, t0
    li   t0, 0x001c0000       # (0, 28)
    add  a3, s1, t0
    li   t0, 0x00020008       # (8, 2)
    add  a1, s1, t0
    li   t0, 0x0a0803
    mul  a0, s0, t0
    li   t0, 0x184060
    add  a0, a0, t0
    call gpu_tri
    addi s0, s0, 1
    li   t0, 24
    blt  s0, t0, draw
    call gpu_flush
    ebreak
@@tests
== 初期化で BASE と SIZE を設定する
reg s2 0
reg s3 8
---
_start: call gpu_init
    li t0, 0x30000000
    lw t1, 0(t0)
    la t2, ring
    sub s2, t1, t2
    lw s3, 4(t0)
    ebreak
== ためるだけでは、まだ描かれない
fb 5 5 0
word ring_tail 1
word ring 0x01ff8000
---
_start: call gpu_init
    li a0, 0xff8000
    call gpu_clear
    ebreak
== ドアベルで画面が塗られる
fb 5 5 0xff8000
fb 127 95 0xff8000
---
_start: call gpu_init
    li a0, 0xff8000
    call gpu_clear
    call gpu_flush
    ebreak
== 三角形を描く
fb 30 20 0x00ff00
fb 90 80 0x000040
fb 100 5 0x000040
---
_start: call gpu_init
    li a0, 0x40
    call gpu_clear
    li a0, 0x00ff00
    li a1, 0x000a000a
    li a2, 0x000a0050
    li a3, 0x0046000a
    call gpu_tri
    call gpu_flush
    ebreak
== 8個より多く頼んでも、失われない
fb 0 0 0x000014
word ring_tail 4
max 20000
---
_start: call gpu_init
    li s0, 1
1:  mv a0, s0
    call gpu_clear
    addi s0, s0, 1
    li t0, 21
    blt s0, t0, 1b
    call gpu_flush
    ebreak
== 満杯になる手前（7個目まで）は、ドアベルを鳴らさない
fb 0 0 0
word ring_tail 7
---
_start: call gpu_init
    li s0, 1
1:  mv a0, s0
    call gpu_clear
    addi s0, s0, 1
    li t0, 8
    blt s0, t0, 1b
    ebreak
@@hint
次のTAILは `addi t3, t2, 1` と `andi t3, t3, 7` で求まります。8（2進数で1000）になったとき、下の3ビットだけを残せば0に戻ります。
@@hint
満杯の処理は、`lw t4, 8(t0)` でHEADを読み、`bne t3, t4, 空きあり` で抜けます。同じなら `sw t2, 12(t0)` でドアベルを鳴らし、HEADを読むところに戻ります。
@@hint
`gpu_clear` から `call gpu_submit` すると、raが上書きされて帰れなくなります。最後の仕事なら `j gpu_submit` で十分です。gpu_submitの `ret` が、直接、呼び出し元に帰ります（末尾呼び出し）。
@@quiz
8個分のリングバッファに、同時にためておけるコマンドは何個ですか？
- [ ] 8個
- [x] 7個
- [ ] 16個
> 8個ためるとHEADとTAILが同じになり、空のときと区別できなくなります。1つ空けておくのがいちばん簡単な解決策です。
