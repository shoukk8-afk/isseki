@@goal クロックで動く回路をVerilogで書きます。題材は、1本の線で文字を送る通信回路UARTです。
@@body
`always @(posedge clk)` と書くと、クロックの立ち上がりでだけ動く回路になります。以前NANDで組んだDフリップフロップが、この1行に入っています。

```verilog
module counter(input clk, input rst, output reg [7:0] q);
  always @(posedge clk) begin
    if (rst) q <= 8'd0;
    else     q <= q + 8'd1;
  end
endmodule
```

## 「=」ではなく「<=」を使う

`<=` は、ノンブロッキング代入と言います。**すべての右辺を先に計算し、クロックの瞬間に一斉に書き込みます**。フリップフロップの動きそのものです。

```verilog
always @(posedge clk) begin
  a <= b;
  b <= a;      // a と b が入れ替わる
end
```

もし `=` で書くと、1行目で書き換わったaを2行目が読むので、両方が同じ値になってしまいます。約束は簡単です。

- `always @(posedge clk)` の中では `<=`
- `always @(*)` の中では `=`

## 1本の線で文字を送る

UART（ユーアート）は、コンピュータの間で文字を送る、もっとも素朴な方法の1つです。1970年代から使われ、いまもマイコンや、サーバーの保守用コンソールで現役です。このあと作るOSも、最初の文字をUARTに出します。

線は1本だけなので、8ビットを1つずつ、決まった時間間隔で送ります。

{{w:uart}}

- 何も送っていないときは1
- まず0を1つ送る（スタートビット）。受け手は、これで始まりを知る
- データ8ビットを、**下の桁から**送る
- 最後に1を送る（ストップビット）

受け手と送り手は、別々の時計で動いています。そこで「1ビットの長さは何クロック」と、速さをあらかじめ決めておきます。115200bpsなら、1ビットは約8.7マイクロ秒です。

## 状態を持つ回路の考え方

送信回路が覚えておくことは3つです。

- `shift`: これから送る10ビット（ストップ、データ8、スタート）
- `left`: 残りのビット数。0なら休み
- `timer`: いまのビットをあと何クロック出し続けるか

「いまの状態」と「入力」から「次の状態」を決める。こういう回路を**ステートマシン**と呼びます。CPUも、大きなステートマシンです。
@@deep 時計のずれに、どこまで耐えられるか
UARTの受け手は、スタートビットの立ち下がりで自分の時計を合わせ直し、各ビットの**真ん中**で値を読みます。最後のストップビットの真ん中は、始まりから9.5ビット後です。そこまでのずれが0.5ビット以内なら読めるので、送り手と受け手の時計は、合わせて約5%までずれても通信できます。1文字ごとに合わせ直すから、安い部品でも動くのです。
@@task
UARTの送信回路を完成させてください。1ビットは `DIV` クロック（ここでは4）です。

- `rst` が1なら、休みの状態に戻す
- 休みのときに `start` が1なら、`{1'b1, data, 1'b0}` を `shift` に入れて送信を始める
- `tx` は、送信中は `shift[0]`、休みのときは1
- `busy` は、送信中だけ1
- 1ビットを `DIV` クロック出し終えたら、`shift` を右に1つずらす

「実行」を押すと、文字 `K`（0x4B）を送る波形が表示されます。
@@code
module uart_tx(
  input clk,
  input rst,
  input start,
  input [7:0] data,
  output tx,
  output busy
);
  localparam DIV = 4;

  reg [9:0] shift;   // これから送るビット。shift[0] が次に出る
  reg [3:0] left;    // 残りのビット数。0 なら休み
  reg [3:0] timer;   // いまのビットの残り時間

<<<
  assign busy = 1'b0;  // TODO
  assign tx   = 1'b1;  // TODO

  always @(posedge clk) begin
    if (rst) begin
      shift <= 10'h3ff;
      left  <= 4'd0;
      timer <= 4'd0;
    end
    // TODO: 休み → 開始 / 時間待ち / 次のビットへ
  end
===
  assign busy = (left != 4'd0);
  assign tx   = busy ? shift[0] : 1'b1;

  always @(posedge clk) begin
    if (rst) begin
      shift <= 10'h3ff;
      left  <= 4'd0;
      timer <= 4'd0;
    end else if (!busy) begin
      if (start) begin
        shift <= {1'b1, data, 1'b0};
        left  <= 4'd10;
        timer <= DIV - 1;
      end
    end else if (timer != 4'd0) begin
      timer <= timer - 4'd1;
    end else begin
      shift <= {1'b1, shift[9:1]};
      left  <= left - 4'd1;
      timer <= DIV - 1;
    end
  end
>>>
endmodule
@@demo
set rst=1 start=0 data=0
tick 2
set rst=0
tick 2
set start=1 data=0x4b
tick 1
set start=0
tick 44
@@tests
== 休みのときは tx=1, busy=0
set rst=1 start=0 data=0
tick 1
set rst=0
tick 3
expect tx=1 busy=0
== スタートビットが4クロック続く
set rst=1 start=0 data=0
tick 1
set rst=0 start=1 data=0x4b
expect busy=0
tick 1
expect tx=0 busy=1
set start=0
tick 3
expect tx=0 busy=1
== 0x4B を下の桁から送る
set rst=1 start=0 data=0
tick 1
set rst=0 start=1 data=0x4b
tick 1
set start=0 data=0
tick 4
expect tx=1
tick 4
expect tx=1
tick 4
expect tx=0
tick 4
expect tx=1
tick 4
expect tx=0
tick 4
expect tx=0
tick 4
expect tx=1
tick 4
expect tx=0
tick 4
expect tx=1 busy=1
tick 3
expect busy=1
tick 1
expect tx=1 busy=0
== 送信中の start は無視する
set rst=1 start=0 data=0
tick 1
set rst=0 start=1 data=0x00
tick 1
set data=0xff
tick 8
expect tx=0 busy=1
tick 20
expect tx=0
== 続けて2文字目を送れる
set rst=1 start=0 data=0
tick 1
set rst=0 start=1 data=0x01
tick 1
set start=0
tick 40
expect busy=0
set start=1 data=0x02
tick 1
set start=0
expect busy=1 tx=0
tick 4
expect tx=0
tick 4
expect tx=1
== 途中のリセットで休みに戻る
set rst=1 start=0 data=0
tick 1
set rst=0 start=1 data=0
tick 5
set rst=1 start=0
tick 1
expect tx=1 busy=0
@@hint
`busy` は `left != 0`、`tx` は `busy ? shift[0] : 1'b1` です。どちらも `assign` で書けます。
@@hint
`always` の中は、4つの場合分けです。①rst ②休み（`!busy`）で、startなら読み込む ③`timer != 0` なら1減らす ④それ以外は、次のビットへ進める（`shift <= {1'b1, shift[9:1]}`、`left <= left - 1`、`timer <= DIV - 1`）。
@@quiz
`always @(posedge clk)` の中で `q <= q + 1; q <= q + 1;` と2回書くと、1クロックでqはいくつ増えますか？
- [x] 1
- [ ] 2
- [ ] エラーになる
> 右辺のqは、どちらもクロックの前の値です。同じ値が2回書き込まれるだけなので、増えるのは1です。後に書いたほうが有効になります。
