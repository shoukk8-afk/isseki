@@goal RISC-Vの命令が動くCPUをVerilogで書きます。FPGAに書き込めば、実物になる回路です。
@@body
Pythonで作ったCPUを、回路に落とします。1クロックで1命令を終える「単一サイクル」方式です。

## 状態は、3つだけ

CPUが覚えているものは、PC、レジスタファイル、データメモリの3つです。残りはすべて、その値から次の値を計算する組み合わせ回路です。

```
         ┌─────────── 次の PC ───────────┐
 PC → 命令メモリ → デコード → レジスタ読み → ALU → データメモリ
                                  ↑─────── 書き戻す値 ───────┘
```

PythonのCPUでは `if op == 0x13:` のように場合分けをしました。回路では、すべての値を同時に計算しておき、MUXで選びます。書くべきものは、結局のところ次の3つのMUXです。

| 選ぶもの | 候補 |
|---|---|
| ALUの2つめの入力 | rs2 か 即値 |
| レジスタに書き戻す値 | ALUの答え、メモリの値、pc+4、即値、pc+即値 |
| 次のPC | pc+4、pc+即値、rs1+即値 |

## 同時に進む世界で考える

次のように書くと、クロックの瞬間に、PC、レジスタ、メモリが**同時に**更新されます。

```verilog
always @(posedge clk) begin
  if (rst) pc <= 32'd0;
  else begin
    pc <= next_pc;
    if (reg_write && rd != 5'd0) x[rd] <= wb;
    if (is_store) ram[alu_y[9:2]] <= rs2_v;
  end
end
```

`x[rd] <= wb` が効くのはクロックの後なので、`addi a0, a0, 1` のように、読む場所と書く場所が同じでも、古い値から新しい値が正しく作られます。

## 速さの限界は、いちばん長い道

単一サイクル方式では、`lw` が最長の道を通ります。命令メモリ、レジスタ、ALU、データメモリ、MUX、レジスタ、と全部を1クロックで通り抜ける必要があるため、クロックは `lw` に合わせて遅くなります。これを段に区切って速くしたものが、パイプラインです。
@@deep FPGAに載せるには
FPGAの中身は、小さな真理値表（LUT）と、フリップフロップと、それらをつなぐ書き換え可能な配線です。LUTは「入力4〜6本の、どんな論理でも表せるメモリ」です。Yosysなどの合成ツールは、Verilogをこの表の組み合わせに変換します。

このCPUを実機に載せるときに変えるのは、おもに3か所です。まず、命令メモリにプログラムを入れます。`initial $readmemh("prog.hex", rom);` の1行で、ファイルから読めます。空のままだと、合成ツールは「何もしない回路」と判断して、全部消してしまいます。次に、FPGAのブロックRAMは、番地を与えた**次の**クロックで値が出るので、読み出しを1クロック待つ段を加えます。最後は入出力で、前回の `uart_tx` の `tx` をチップの端子に割り当てれば、パソコンに文字が届きます。

基板は、Tang Nano 9KやiCEBreakerなどが入門用によく使われます。picorv32やSERVなど、公開されている小さなRISC-Vの設計を読むと、次の一歩が見えてきます。
@@task
デコードと即値、ALUは書いてあります。3つのMUXと、分岐の判定を完成させてください。

- `alu_b`: R形式と分岐ならrs2、それ以外は即値
- `wb`: 書き戻す値
- `take`: 分岐が成立するか（6種類）
- `next_pc`: 次のPC

対応する命令は、R形式、I形式の計算、`lw`、`sw`、分岐、`jal`、`jalr`、`lui`、`auipc` です。`ecall` が来ると `halt` が1になり、PCが止まります。
@@code
module cpu(input clk, input rst, output reg [31:0] pc, output halt);
  reg [31:0] rom [0:63];    // 命令メモリ
  reg [31:0] ram [0:255];   // データメモリ
  reg [31:0] x   [0:31];    // レジスタファイル

  // フェッチとデコード
  wire [31:0] inst = rom[pc[7:2]];
  wire [6:0]  op = inst[6:0];
  wire [4:0]  rd = inst[11:7], rs1 = inst[19:15], rs2 = inst[24:20];
  wire [2:0]  f3 = inst[14:12];

  wire is_r = (op == 7'h33), is_i = (op == 7'h13), is_load = (op == 7'h03), is_store = (op == 7'h23);
  wire is_br = (op == 7'h63), is_jal = (op == 7'h6f), is_jalr = (op == 7'h67);
  wire is_lui = (op == 7'h37), is_auipc = (op == 7'h17);
  assign halt = (op == 7'h73);

  wire [31:0] imm_i = {{20{inst[31]}}, inst[31:20]};
  wire [31:0] imm_s = {{20{inst[31]}}, inst[31:25], inst[11:7]};
  wire [31:0] imm_b = {{19{inst[31]}}, inst[31], inst[7], inst[30:25], inst[11:8], 1'b0};
  wire [31:0] imm_u = {inst[31:12], 12'd0};
  wire [31:0] imm_j = {{11{inst[31]}}, inst[31], inst[19:12], inst[20], inst[30:21], 1'b0};
  wire [31:0] imm = is_store ? imm_s : is_br ? imm_b : (is_lui | is_auipc) ? imm_u : is_jal ? imm_j : imm_i;

  wire [31:0] rs1_v = (rs1 == 5'd0) ? 32'd0 : x[rs1];
  wire [31:0] rs2_v = (rs2 == 5'd0) ? 32'd0 : x[rs2];

  // ALU
<<<
  wire [31:0] alu_b = rs2_v;  // TODO: rs2 か即値かを選ぶ
===
  wire [31:0] alu_b = (is_r | is_br) ? rs2_v : imm;
>>>
  wire alt = inst[30] & (is_r | (is_i & (f3 == 3'd5)));
  wire [2:0] alu_f = (is_r | is_i) ? f3 : 3'd0;   // load, store, jalr は足し算
  reg [31:0] alu_y;
  always @(*) begin
    case (alu_f)
      3'd0: alu_y = alt ? rs1_v - alu_b : rs1_v + alu_b;
      3'd1: alu_y = rs1_v << alu_b[4:0];
      3'd2: alu_y = {31'd0, $signed(rs1_v) < $signed(alu_b)};
      3'd3: alu_y = {31'd0, rs1_v < alu_b};
      3'd4: alu_y = rs1_v ^ alu_b;
      3'd5: begin
        if (alt) alu_y = $signed(rs1_v) >>> alu_b[4:0];
        else     alu_y = rs1_v >> alu_b[4:0];
      end
      3'd6: alu_y = rs1_v | alu_b;
      default: alu_y = rs1_v & alu_b;
    endcase
  end

  // 分岐の判定
  reg take;
  always @(*) begin
    case (f3)
      3'd0: take = (rs1_v == rs2_v);
<<<
      // TODO: 1 bne, 4 blt, 5 bge, 6 bltu, 7 bgeu
===
      3'd1: take = (rs1_v != rs2_v);
      3'd4: take = ($signed(rs1_v) < $signed(rs2_v));
      3'd5: take = ($signed(rs1_v) >= $signed(rs2_v));
      3'd6: take = (rs1_v < rs2_v);
      3'd7: take = (rs1_v >= rs2_v);
>>>
      default: take = 1'b0;
    endcase
  end

  // 書き戻しと次の PC
  wire [31:0] pc4 = pc + 32'd4;
<<<
  wire [31:0] wb = alu_y;       // TODO: load, jal/jalr, lui, auipc のときは別の値
  wire [31:0] next_pc = pc4;    // TODO: 成立した分岐と jal、jalr のとき
===
  wire [31:0] wb = is_load ? ram[alu_y[9:2]]
                 : (is_jal | is_jalr) ? pc4
                 : is_lui ? imm
                 : is_auipc ? pc + imm
                 : alu_y;
  wire [31:0] next_pc = is_jalr ? {alu_y[31:1], 1'b0}
                      : (is_jal | (is_br & take)) ? pc + imm
                      : pc4;
>>>
  wire reg_write = !(is_store | is_br | halt);

  always @(posedge clk) begin
    if (rst) pc <= 32'd0;
    else if (!halt) begin
      pc <= next_pc;
      if (reg_write && rd != 5'd0) x[rd] <= wb;
      if (is_store) ram[alu_y[9:2]] <= rs2_v;
    end
  end
endmodule
@@demo
set rom[0]=0x00000513 rom[1]=0x00100293 rom[2]=0x00500313 rom[3]=0x00550533 rom[4]=0x00128293 rom[5]=0xfe535ce3 rom[6]=0x00000073
set rst=1
tick 1
set rst=0
tick 20
@@tests
== addi と add
set rom[0]=0x00500513 rom[1]=0xffd00593 rom[2]=0x00b50633 rom[3]=0x40b506b3 rom[4]=0x00000073
set rst=1
tick 1
set rst=0
tick 6
expect x[10]=5 x[11]=-3 x[12]=2 x[13]=8 halt=1 pc=16
== sw と lw
set rom[0]=0x02a00593 rom[1]=0x04b02423 rom[2]=0x04802603 rom[3]=0x00000073
set rst=1
tick 1
set rst=0
tick 5
expect x[12]=42 ram[18]=42
== lui と auipc
set rom[0]=0x12345537 rom[1]=0x00001597 rom[2]=0x00000073
set rst=1
tick 1
set rst=0
tick 4
expect x[10]=0x12345000 x[11]=0x1004
== jal と jalr（関数の呼び出し）
set rom[0]=0x00c000ef rom[1]=0x00150513 rom[2]=0x00000073 rom[3]=0x02800513 rom[4]=0x00008067
set rst=1
tick 1
set rst=0
tick 1
expect pc=12 x[1]=4
tick 2
expect pc=4
tick 2
expect x[10]=41 halt=1
== 6種類の分岐
set rom[0]=0xfff00513 rom[1]=0x00100593 rom[2]=0x00b50663 rom[3]=0x00b51463 rom[4]=0x00000073 rom[5]=0x00b54463 rom[6]=0x00000073 rom[7]=0x00b55a63 rom[8]=0x00b56863 rom[9]=0x00b57463 rom[10]=0x00000073 rom[11]=0x00700613 rom[12]=0x00000073
set rst=1
tick 1
set rst=0
tick 12
expect x[12]=7 pc=48
== 1から5までの和（ループ）
set rom[0]=0x00000513 rom[1]=0x00100293 rom[2]=0x00500313 rom[3]=0x00550533 rom[4]=0x00128293 rom[5]=0xfe535ce3 rom[6]=0x00000073
set rst=1
tick 1
set rst=0
tick 25
expect x[10]=15 halt=1
== x0 への書き込みは捨てる
set rom[0]=0x06300013 rom[1]=0x00000533 rom[2]=0x00000073
set rst=1
tick 1
set rst=0
tick 4
expect x[10]=0
@@hint
`alu_b` は `(is_r | is_br) ? rs2_v : imm` です。storeの番地も rs1 + 即値 なので、即値の側になります。
@@hint
`wb` は、`条件1 ? 値1 : 条件2 ? 値2 : ... : alu_y` と並べます。`jal` と `jalr` は `pc4`、`lui` は `imm`、`auipc` は `pc + imm` です。
@@hint
`next_pc` は3択です。`jalr` は `{alu_y[31:1], 1'b0}`、`jal` か成立した分岐は `pc + imm`、それ以外は `pc4` です。
@@quiz
この回路で、`auipc` のための足し算 `pc + imm` は、`add` 命令を実行している間、どうなっていますか？
- [ ] 使わないので、計算されない
- [x] 計算されているが、MUXで選ばれない
- [ ] ALUを借りて計算されている
> 回路は、書いた分だけ実体として存在し、いつも動いています。面積を減らしたければ、「同時に使わない足し算は1つの加算器で共用する」ように設計し直します。
