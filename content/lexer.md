@@goal Cのプログラムの文字の並びを、意味のある単語の並びに切り分けます。
@@body
アセンブリで大きなプログラムを書くのは、骨が折れます。レジスタの割り当てもスタックの管理も、全部自分の仕事だからです。それを引き受けてくれるのがコンパイラです。ここから3レッスンで、**C言語の小さな部分集合を、あなたのアセンブラが読めるアセンブリに変えるコンパイラ**を作ります。

最後のOSの部では、このコンパイラで書いたシェルが、あなたのOSの上で動きます。

## コンパイラは3段の流れ作業

{{w:compiler}}

1. **字句解析**: 文字の並び → 単語（トークン）の並び
2. **構文解析**: 単語の並び → 木（どの演算が先か、どの文がifの中か）
3. **コード生成**: 木 → アセンブリ

段ごとに分けると、1つずつは驚くほど小さくなります。

## 単語に切る

```c
while (i <= 10) total = total + i; // 合計
```

人の目には、`while`、`(`、`i`、`<=`、`10` と切れて見えます。プログラムにとっては、ただの文字の並びです。左から1文字ずつ見て、次の規則で切っていきます。

- 空白と改行、コメント（`//` から行末、`/*` から `*/`）は飛ばす
- 数字で始まれば数。`0x` なら16進
- 英字か `_` で始まれば名前。英数字と `_` が続く限り伸ばす
- `'A'` は文字。値は文字コードの**数**にする
- `"..."` は文字列
- 残りは記号

## いちばん長く取る

`<=` を `<` と `=` に切ってはいけません。`<` を見つけたら、次の文字も見て、2文字の記号として成り立つなら、2文字で取ります。この「できるだけ長く取る」という決まりを、最長一致と言います。

`iffy` が `if` と `fy` にならないのも、同じ理由です。名前は、伸ばせる限り伸ばしてから、最後に予約語かどうかを調べます。
@@deep 文脈で変わる記号
C言語の `a * b;` は、掛け算にも、「a型へのポインタbの宣言」にも読めます。どちらになるかは、aが型の名前かどうかで決まります。そのため本物のCコンパイラでは、構文解析で覚えた型の名前を、字句解析に教え返す必要があります。C++の `a<b<c>>` では、最後の `>>` が右シフトか閉じ括弧2つかを、文脈で決めなければなりません。

多くの新しい言語は、こうした曖昧さが出ないように文法を設計しています。Goが変数を `var x int` の順に書くのも、宣言を先頭の単語だけで見分けられるようにするためです。
@@task
`lexer.py` の `tokenize(source)` を完成させてください。トークンは `Token(kind, value, line)` です。

| kind | value | 例 |
|---|---|---|
| `"num"` | 整数 | `42` `0xff` `'A'` |
| `"name"` | 文字列 | `while` `total` |
| `"str"` | 文字列の中身（`\n` などは変換済み） | `"Hi\n"` |
| `"op"` | 記号 | `<=` `+` `(` |
| `"eof"` | `""` | 最後に必ず1つ |

`if` や `while` などの予約語も `"name"` のままで構いません。構文解析のほうで見分けます。知らない文字は、行番号を付けて `CompileError` にします。
@@code
class CompileError(Exception):
    def __init__(self, message, line):
        super().__init__(("%d行目: " % line if line else "") + message)

class Token:
    def __init__(self, kind, value, line):
        self.kind, self.value, self.line = kind, value, line

    def __repr__(self):
        return "%s:%r" % (self.kind, self.value)

TWO = ("<=", ">=", "==", "!=", "&&", "||")
ONE = "+-*/%<>=!(){},;"
ESC = {"n": "\n", "t": "\t", "r": "\r", "0": "\0", "\\": "\\", "'": "'", '"': '"'}

def is_name_start(c):
    return c.isalpha() or c == "_"

def is_name_part(c):
    return is_name_start(c) or c.isdigit()

def read_quoted(s, i, line):
    """s[i] にある引用符から、閉じる引用符まで読む。(中身, 次の位置)"""
    quote, out = s[i], ""
    i += 1
    while i < len(s) and s[i] != quote:
        if s[i] == "\n":
            break
        if s[i] == "\\" and i + 1 < len(s):
            i += 1
            out += ESC.get(s[i], s[i])
        else:
            out += s[i]
        i += 1
    if i >= len(s) or s[i] != quote:
        raise CompileError("引用符が閉じていません", line)
    return out, i + 1

def tokenize(s):
    out, i, line = [], 0, 1
    while i < len(s):
        c = s[i]
        if c == "\n":
            line += 1
            i += 1
        elif c in " \t\r":
            i += 1
<<<
        # TODO: // のコメントと /* */ のコメント（中の改行も数える）
        # TODO: 数（10進と 0x...）
        # TODO: 名前
===
        elif s[i:i + 2] == "//":
            while i < len(s) and s[i] != "\n":
                i += 1
        elif s[i:i + 2] == "/*":
            end = s.find("*/", i + 2)
            if end < 0:
                raise CompileError("コメントが閉じていません", line)
            line += s[i:end].count("\n")
            i = end + 2
        elif c.isdigit():
            j = i
            while j < len(s) and is_name_part(s[j]):
                j += 1
            try:
                out.append(Token("num", int(s[i:j], 0), line))
            except ValueError:
                raise CompileError("数として読めません: %s" % s[i:j], line)
            i = j
        elif is_name_start(c):
            j = i
            while j < len(s) and is_name_part(s[j]):
                j += 1
            out.append(Token("name", s[i:j], line))
            i = j
>>>
        elif c == "'":
            text, i = read_quoted(s, i, line)
            if len(text) != 1:
                raise CompileError("'A' のように1文字だけ書いてください", line)
            out.append(Token("num", ord(text), line))
        elif c == '"':
            text, i = read_quoted(s, i, line)
            out.append(Token("str", text, line))
<<<
        # TODO: 2文字の記号（TWO）を先に、次に1文字の記号（ONE）
===
        elif s[i:i + 2] in TWO:
            out.append(Token("op", s[i:i + 2], line))
            i += 2
        elif c in ONE:
            out.append(Token("op", c, line))
            i += 1
>>>
        else:
            raise CompileError("使えない文字です: %s" % c, line)
    out.append(Token("eof", "", line))
    return out

SAMPLE = """int main() {
  int i = 0x10;            // 16
  while (i <= 100) i = i * 2;
  putc('A'); puts("ok\\n");
  return i;
}"""

if __name__ == "__main__":
    line = 0
    for t in tokenize(SAMPLE):
        if t.line != line:
            line = t.line
            print("\n%2d |" % line, end="")
        print(" ", t, end="")
    print()
@@tests
from lexer import *

def toks(s):
    return [(t.kind, t.value) for t in tokenize(s)[:-1]]

@test("数と名前")
def _():
    eq(toks("x1 = 42"), [("name", "x1"), ("op", "="), ("num", 42)], "x1 = 42")
    eq(toks("0xff 0 _a"), [("num", 255), ("num", 0), ("name", "_a")], "0xff 0 _a")

@test("いちばん長く取る")
def _():
    eq(toks("a<=b"), [("name", "a"), ("op", "<="), ("name", "b")], "a<=b")
    eq(toks("a<b"), [("name", "a"), ("op", "<"), ("name", "b")], "a<b")
    eq(toks("a==b=c"), [("name", "a"), ("op", "=="), ("name", "b"), ("op", "="), ("name", "c")], "a==b=c")
    eq(toks("iffy whiled"), [("name", "iffy"), ("name", "whiled")], "iffy whiled")

@test("コメントを飛ばす")
def _():
    eq(toks("a // b c\nd"), [("name", "a"), ("name", "d")], "// のコメント")
    eq(toks("a /* b\n c */ d / e"), [("name", "a"), ("name", "d"), ("op", "/"), ("name", "e")], "/* */ のコメント")

@test("文字と文字列")
def _():
    eq(toks("'A' '\\n' ' '"), [("num", 65), ("num", 10), ("num", 32)], "文字")
    eq(toks('puts("a//b\\n");'), [("name", "puts"), ("op", "("), ("str", "a//b\n"), ("op", ")"), ("op", ";")], "文字列の中の //")

@test("行番号")
def _():
    t = tokenize("a\n/* x\ny */ b\n\nc")
    eq([(x.value, x.line) for x in t], [("a", 1), ("b", 3), ("c", 5), ("", 5)], "(値, 行)")
    eq(t[-1].kind, "eof", "最後のトークン")

@test("間違いを行番号つきで断る")
def _():
    raises(CompileError, lambda: tokenize("a $ b"), "知らない文字 $")
    raises(CompileError, lambda: tokenize("12abc"), "12abc")
    raises(CompileError, lambda: tokenize("/* 閉じない"), "閉じないコメント")
    try:
        tokenize("a\nb\n  @")
    except CompileError as e:
        ok(str(e).startswith("3行目"), "エラーは「3行目」で始まるはずです: %s" % e)
@@hint
名前は、`j = i` から始めて、`is_name_part(s[j])` が成り立つ間 `j` を進め、`s[i:j]` を取り出します。最後に `i = j` とするのを忘れると、無限ループになります。
@@hint
数も同じように、`is_name_part` で伸ばしてから `int(s[i:j], 0)` で変換します。0を渡すと `0x` を16進として読んでくれます。`12abc` のような間違いは `ValueError` になるので、`CompileError` に変えて投げ直します。
@@hint
`//` と `/*` の判定は、記号の `/` より前に置いてください。後ろにあると、割り算として先に取られてしまいます。
@@quiz
`a+++b` を最長一致で切ると、Cコンパイラはどう読むでしょうか？（C言語には `++` という記号があります）
- [x] `a ++ + b`
- [ ] `a + ++ b`
- [ ] どちらとも決まらないので、エラー
> 左から、取れるだけ長く取るので、最初に `++` が取れます。残りが `+` と `b` です。最長一致は、機械的に1通りに決まるのが長所です。
