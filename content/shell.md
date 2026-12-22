@@goal 自分のCコンパイラで、自分のOSの上で動くシェルを書きます。
@@body
電源を入れて最初に出会うプログラム。1文字ずつ受け取り、意味を読み取り、仕事をして、また待つ。それが**シェル**です。

今回はCで書きます。翻訳するのは、第4部で作った**あなたのコンパイラ**です。動く場所は、第6部で作ったOSの、ユーザーモードです。

## アプリからOSまで、1文字の旅

`putc('A')` と書いたとき、何が起きるか。もう、全部言えるはずです。

{{w:journey}}

`putc` の正体は、次の3行です。C言語の標準ライブラリにも、同じ役目の小さな関数がたくさん入っています。

```asm
putc:
    li   a7, 1
    ecall
    ret
```

使える関数は、これだけです。

| 関数 | すること |
|---|---|
| `putc(c)`、`puts("文字列")` | 表示する |
| `getc()` | 1文字を受け取る。なければ−1 |
| `time()` | 起動してから実行した命令の数 |
| `yield()`、`exit()` | 譲る、終わる |
| `clear(色)`、`tri(色, p0, p1, p2)`、`flush()` | 絵を描く |

## 待つときは、譲る

`getc()` は、キーが押されていなければ、すぐに−1を返します。だから、届くまで繰り返し聞く必要があります。そのとき、ただ回り続けると、持ち時間を全部むだに使います。`−1` だったら `yield()` で譲る。隣で動くプログラムへの思いやりです。

## 4文字を、1つの整数に詰める

あなたのCには、まだ配列がありません。それでも、コマンド名は扱えます。文字は8ビット、整数は32ビットなので、**4文字までなら1つの整数に入る**のです。

```
'h' → 0x00000068
'e' → 0x00006865      前の値 × 256 + 文字
'l' → 0x0068656c
'p' → 0x68656c70      これが help
```

比べるのも、整数の比較1回で済みます。苦しまぎれに見えますが、本物でも使われている技です。画像や音声のファイルには、4文字の名前を32ビットの整数として書き込む形式がいくつもあります。
@@deep 計算の優先順位を、木を作らずに守る
`calc` は、`12+30*2` を左から1回読むだけで、掛け算を先に計算します。秘密は、変数を2つに分けることです。

- `total`: もう確定した足し算の合計
- `term`: まだ掛け算が続くかもしれない、いまの項

`+` が来たら `term` は確定するので `total` に足し、次の数を新しい `term` にします。`*` が来たら、`term` に掛けます。最後に `total + term` が答えです。電卓のような小さな道具では、構文木を作るより、こちらのほうが手軽です。
@@deep 本物のシェルは、どうやってプログラムを起動するか
このシェルのコマンドは、シェルの中の関数です。UNIXのシェルは、`fork` で自分自身を複製し、複製のほうが `exec` で別のプログラムに中身を入れ替えます。元のシェルは `wait` で終わるのを待ちます。

2段階に分かれているおかげで、`fork` と `exec` の間に、複製の側で入出力の行き先を付け替えられます。`ls > list.txt` や `a | b` は、起動されるプログラムを一切変えずに実現されています。
@@task
`shell.c` を完成させてください。使えるのは、あなたのコンパイラが知っている書き方だけです（`int`、`if`、`while`、関数、`return`）。

1. `readkey()`: 1文字届くまで待って返す。待つ間は譲る。13（`\r`）は10（`\n`）に直す
2. `putnum(n)`: 整数を10進で表示する。負の数にも対応する
3. `readword()`: 改行まで読み、4文字までを1つの整数に詰めて返す。打った文字は表示し、5文字目からは無視する。バックスペース（8か127）で1文字消す
4. `calc()`: 数と演算子を読む。演算子や改行が来たときの計算を書く。かっこは扱わなくて構わない
@@use uart.s gpu.s trap.s syscall.s sched.s
@@code
// 1文字届くまで待つ
int readkey() {
<<<
  return getc();              // TODO: -1 の間は yield() して待つ
===
  int c = getc();
  while (c < 0) {
    yield();
    c = getc();
  }
  if (c == 13) return 10;
  return c;
>>>
}

// 10進で表示する
int putnum(int n) {
<<<
  putc('?');                  // TODO: 10以上なら、まず n / 10 を表示する
===
  if (n < 0) {
    putc('-');
    n = -n;
  }
  if (n >= 10) putnum(n / 10);
  putc('0' + n % 10);
>>>
}

int name(int a, int b, int c, int d) {
  return ((a * 256 + b) * 256 + c) * 256 + d;
}

// 改行まで読み、4文字までを1つの整数に詰める
int readword() {
  int word = 0;
  int c = readkey();
  while (c != 10) {
<<<
    // TODO: 8 か 127 なら1文字消す。画面では putc(8); putc(' '); putc(8);
    // TODO: それ以外は、4文字未満（word < 0x1000000）なら詰めて表示する
===
    if (c == 8 || c == 127) {
      if (word) {
        word = word / 256;
        putc(8); putc(' '); putc(8);
      }
    } else if (word < 0x1000000) {
      word = word * 256 + c;
      putc(c);
    }
>>>
    c = readkey();
  }
  putc(10);
  return word;
}

// 12+30*2 のような式を計算する
int calc() {
  int total = 0;              // 確定した合計
  int term = 0;               // いまの項
  int n = 0;                  // 読んでいる途中の数
  int op = '+';               // n の前にあった演算子
  int c = 0;
  puts("式: ");
  while (c != 10) {
    c = readkey();
    if (c != 10) putc(c);
    if (c >= '0' && c <= '9') {
      n = n * 10 + c - '0';
    } else if (c != ' ') {    // 演算子か改行。ここで op と n を片付ける
<<<
      // TODO: op が '*' や '/' なら、term に掛ける（割る）
      // TODO: op が '+' や '-' なら、term を total に足し、n（か -n）を新しい term に
===
      if (op == '*') term = term * n;
      else if (op == '/') term = term / n;
      else {
        total = total + term;
        if (op == '-') term = -n;
        else term = n;
      }
>>>
      op = c;
      n = 0;
    }
  }
  puts("\n= ");
  putnum(total + term);
  putc(10);
}

int at(int x, int y) { return y * 65536 + x; }

// 画面の右側に、旗を立てる
int draw() {
  int c = (time() / 64) % 100 + 155;
  tri(0xd8e4e0, at(90, 14), at(92, 14), at(90, 88));
  tri(0xd8e4e0, at(92, 14), at(92, 88), at(90, 88));
  tri(c * 65536 + 0x5040, at(93, 16), at(122, 28), at(93, 42));
  flush();
}

int help() {
  puts("help  使い方\n");
  puts("time  実行した命令の数\n");
  puts("calc  計算\n");
  puts("draw  旗を立てる\n");
  puts("exit  終わる\n");
}

int main() {
  int w = 0;
  puts("一石シェル（help で使い方）\n");
  while (w != name('e', 'x', 'i', 't')) {
    puts("$ ");
    w = readword();
    if (w == name('h', 'e', 'l', 'p')) help();
    else if (w == name('t', 'i', 'm', 'e')) { putnum(time()); putc(10); }
    else if (w == name('c', 'a', 'l', 'c')) calc();
    else if (w == name('d', 'r', 'a', 'w')) draw();
    else if (w != 0 && w != name('e', 'x', 'i', 't')) puts("知らないコマンドです\n");
  }
}
@@lib
# ---- 起動: main をユーザーモードのプロセスとして始める ----
.text
_start:
    la   sp, boot_stack
    call gpu_init
    la   a0, main_start
    la   a1, main_stack
    call proc_create
    call proc_ctx
    mv   s0, a0
    call trap_init
    call timer_next
    li   t0, 0x80
    csrw mie, t0
    mv   a0, s0
    j    user_start
# ---- ユーザー側のライブラリ ----
main_start:
    call main
exit:  li a7, 7
    ecall
putc:  li a7, 1
    ecall
    ret
getc:  li a7, 2
    ecall
    ret
time:  li a7, 3
    ecall
    ret
clear: li a7, 4
    ecall
    ret
tri:   li a7, 5
    ecall
    ret
flush: li a7, 6
    ecall
    ret
yield: li a7, 8
    ecall
    ret
puts:
    mv   t1, a0
1:  lbu  a0, 0(t1)
    beqz a0, 2f
    li   a7, 1
    ecall
    addi t1, t1, 1
    j    1b
2:  ret
.bss
.align 4
.space 1024
boot_stack:
.space 4096
main_stack:
.text
@@driver
input "help\ncalc\n12+30*2\ndraw\ntime\nexit\n"
max 3000000
---
@@tests
== help と exit が動く
input "help\nexit\n"
contains "$ help\nhelp  "
contains "$ exit\n"
exit 0
max 400000
---
== 知らないコマンドと、空の行
input "abc\n\nexit\n"
contains "$ abc\n知らないコマンドです\n$ \n$ exit"
exit 0
max 400000
---
== Enter が \r で届いても動く
input "help\rexit\r"
contains "$ help\nhelp  "
exit 0
max 400000
---
== バックスペースで打ち直せる
input "hexx\b\blp\nexit\n"
contains "hexx\b \b\b \blp\nhelp  "
exit 0
max 400000
---
== 消しすぎても壊れない。5文字目からは無視する
input "\b\bhelpme\nexit\n"
contains "$ help\nhelp  "
exit 0
max 400000
---
== 足し算と掛け算の順番
input "calc\n12+30*2\ncalc\n2*3*4+100/7\nexit\n"
contains "= 72\n"
contains "= 38\n"
exit 0
max 600000
---
== 負の数と、1桁の数
input "calc\n3-10*2\ncalc\n5-5\ncalc\n0-7-1000\nexit\n"
contains "= -17\n"
contains "= 0\n"
contains "= -1007\n"
exit 0
max 800000
---
== 旗が立つ
input "draw\nexit\n"
fb 91 50 0xd8e4e0
exit 0
max 600000
---
@@hint
`readkey` は、`int c = getc();` のあと `while (c < 0) { yield(); c = getc(); }`。最後に、13なら10を返します。
@@hint
`putnum` は、自分自身を呼ぶと短く書けます。`if (n >= 10) putnum(n / 10);` で上の桁を先に出し、`putc('0' + n % 10);` で最後の桁を出します。負の数は、先に `-` を出して `n = -n;`。
@@hint
`readword` で1文字を足すのは `word = word * 256 + c;`、消すのは `word = word / 256;` です。4文字入っていると `word` は0x1000000以上なので、それ未満のときだけ足します。
@@hint
`calc` では、`op` が `*` なら `term = term * n;`、`/` なら `term = term / n;`。`+` と `-` なら、`total = total + term;` としてから、`term` を `n` か `-n` にします。
@@quiz
`putc('A')` を1回呼ぶ間に、CPUの権限は何回切り替わりますか？
- [ ] 0回。関数を呼ぶだけだから
- [ ] 1回。ユーザーからマシンへ
- [x] 2回。ユーザーからマシンへ、そしてユーザーへ
> `ecall` でマシンモードに上がり、`mret` でユーザーモードに戻ります。1文字ごとにこの往復をするのは、もったいない。本物の標準ライブラリが、文字をためてからまとめて頼むのは、このためです。
