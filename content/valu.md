@@goal PythonのALUを、チップやFPGAに変換できる言語Verilogで書き直します。
@@body
Pythonで作った回路は、回路の**まね**でした。同じものを、工場に送れる形で書いてみましょう。Verilog（ベリログ）は、回路を記述する言語です。GPUやスマートフォンのチップの多くが、Verilogか、その後継のSystemVerilogで設計されています。

書いたコードは「論理合成」というツールがゲートの配線に変換します。実物のチップを作る代わりに、**FPGA**という、中の配線を書き換えられるチップに書き込めば、数千円の基板でも自分の回路が動きます。

## プログラムではなく、配線図

いちばん大切なのは、Verilogは**上から順に実行されるものではない**ということです。

```verilog
module half_adder(input a, input b, output s, output c);
  assign s = a ^ b;
  assign c = a & b;
endmodule
```

2つの `assign` は、2本の配線です。同時に、いつも働いています。順番を入れ替えても、同じ回路ができます。

## 幅を持った線の束

`[31:0]` は、31番から0番までの32本の線の束です。

| 書き方 | 意味 |
|---|---|
| `wire [31:0] a` | 32本の線 |
| `a[7:0]` | 下の8本 |
| `a[31]` | 最上位の1本 |
| `{a, b}` | 2つの束をつなげる |
| `{20{a[31]}}` | 同じ線を20本に複製する（符号拡張に使う） |
| `32'hFF` `4'b1010` `8'd200` | 幅を付けた定数。16進、2進、10進 |

## 組み合わせ回路を always で書く

たくさんの中から1つを選ぶ回路は、`always @(*)` と `case` を使うと読みやすくなります。

```verilog
reg [31:0] y;
always @(*) begin
  case (op)
    2'd0: y = a + b;
    2'd1: y = a & b;
    default: y = 32'd0;
  endcase
end
```

`always @(*)` は「右辺のどれかが変わったら計算し直す」という意味で、組み合わせ回路になります。`always` の中で代入する信号は `reg` と宣言しますが、名前に反して、これだけではレジスタにはなりません。

**`default` は必ず書いてください。** どの条件にも当てはまらないときの値を書かないと、「前の値を保つ」という意味になり、記憶回路（ラッチ）が勝手に作られてしまいます。初心者がいちばんよく踏む落とし穴です。
@@deep このページのシミュレータについて
ここでは、よく使う書き方だけに対応した小さなシミュレータを、ブラウザの中で動かしています。本物のVerilogの信号は、0と1のほかに、x（不定）とz（未接続）を持ちます。電源を入れた直後のレジスタの値は不定なので、本物のシミュレータではxになります。このページでは0として扱うので、リセットの書き忘れに気づきにくい点に注意してください。

課題のコードは普通のVerilog-2001なので、無料のシミュレータIcarus Verilogや、合成ツールYosysでもそのまま使えます。
@@task
RISC-VのALUを、Verilogで書いてください。`op` は4ビットで、上の1ビットが命令の30ビット目、下の3ビットが `f3` です。

| op | 計算 | op | 計算 |
|---|---|---|---|
| 0000 | a + b | 1000 | a − b |
| 0001 | a << b[4:0] | 0101 | a >> b[4:0]（0で埋める） |
| 0010 | 符号付き a < b | 1101 | a >>> b[4:0]（符号で埋める） |
| 0011 | 符号なし a < b | 0110 | a \| b |
| 0100 | a ^ b | 0111 | a & b |

`zero` は、yが0のとき1になる出力です。符号付きの計算には `$signed(a)` を使います。
@@code
module alu(
  input  [31:0] a,
  input  [31:0] b,
  input  [3:0]  op,
  output reg [31:0] y,
  output zero
);
<<<
  assign zero = 1'b0;  // TODO

  always @(*) begin
    case (op)
      4'b0000: y = a + b;
      // TODO: 残りの演算
      default: y = 32'd0;
    endcase
  end
===
  assign zero = (y == 32'd0);

  always @(*) begin
    case (op)
      4'b0000: y = a + b;
      4'b1000: y = a - b;
      4'b0001: y = a << b[4:0];
      4'b0010: y = {31'd0, $signed(a) < $signed(b)};
      4'b0011: y = {31'd0, a < b};
      4'b0100: y = a ^ b;
      4'b0101: y = a >> b[4:0];
      4'b1101: y = $signed(a) >>> b[4:0];
      4'b0110: y = a | b;
      4'b0111: y = a & b;
      default: y = 32'd0;
    endcase
  end
>>>
endmodule
@@demo
set a=12 b=5 op=0
rec
set op=8
rec
set op=1
rec
set op=4
rec
set op=6
rec
set op=7
rec
set a=-16 b=2 op=13
rec
set op=5
rec
@@tests
== 足し算と引き算
set a=12 b=5 op=0
expect y=17 zero=0
set op=8
expect y=7
set a=5 b=12
expect y=-7
set a=0xffffffff b=1 op=0
expect y=0 zero=1
== ビット演算
set a=0xff00ff00 b=0x0ff00ff0 op=4
expect y=0xf0f0f0f0
set op=6
expect y=0xfff0fff0
set op=7
expect y=0x0f000f00
== 比較
set a=-1 b=1 op=2
expect y=1
set op=3
expect y=0
set a=1 b=-1 op=2
expect y=0
set op=3
expect y=1
set a=7 b=7 op=2
expect y=0 zero=1
== シフト
set a=1 b=31 op=1
expect y=0x80000000
set a=0x80000000 b=31 op=5
expect y=1
set op=13
expect y=0xffffffff
set a=-16 b=2 op=13
expect y=-4
set a=1 b=33 op=1
expect y=2
== zero出力
set a=5 b=5 op=8
expect y=0 zero=1
set a=5 b=4
expect y=1 zero=0
@@hint
比較の結果は1ビットなので、32ビットに広げます。`{31'd0, $signed(a) < $signed(b)}` と書くと、0を31個と1ビットの結果がつながります。
@@hint
算術右シフトは `$signed(a) >>> b[4:0]` です。`>>>` を使っても、`a` が符号なしのままだと0で埋められます。
@@quiz
`assign x = a + b;` と `assign y = x + c;` の順番を入れ替えると、どうなりますか？
- [ ] yに古いxが使われて、結果が変わる
- [x] 何も変わらない。同じ配線になる
- [ ] xが宣言される前に使われるので、エラーになる
> assignは文の実行ではなく、配線の宣言です。信号は書いた順番ではなく、つながりに沿って伝わります。
