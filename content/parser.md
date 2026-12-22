@@goal 単語の並びから、計算の順番と文の入れ子を表す「木」を組み立てます。
@@body
`1 + 2 * 3` は7です。左から順に計算して9にしてはいけません。単語の並びには、どちらを先に計算するかが書かれていないので、文法を知っている側が組み立てる必要があります。

## 構文木

答えは、木の形で表せます。下にあるものほど、先に計算します。式を入れて、形を確かめてください。

{{w:ast}}

プログラムでは、木をタプルの入れ子で表します。

```python
("bin", "+", ("num", 1), ("bin", "*", ("num", 2), ("num", 3)))
```

## 優先順位のはしごを登る

演算子に、結びつきの強さを決めます。

| 強さ | 演算子 |
|---|---|
| 6 | `*` `/` `%` |
| 5 | `+` `-` |
| 4 | `<` `>` `<=` `>=` |
| 3 | `==` `!=` |
| 2 | `&&` |
| 1 | `\|\|` |

手順は、短い1つの関数で書けます。`expr(最低の強さ)` は、「**その強さ以上の演算子だけを飲み込む**」という約束で動きます。

```
expr(min):
    left = 数や変数や括弧などの、いちばん小さな部品
    次の演算子の強さ p が min 以上である間:
        演算子を取る
        right = expr(p + 1)          ← 自分より強いものだけを右に任せる
        left = (演算子, left, right)
    left を返す
```

`p + 1` が要です。同じ強さの演算子は右側に渡さず、自分のループで受け取るので、`10 - 3 - 2` は `(10 - 3) - 2` という左結合になります。もし `expr(p)` と書くと `10 - (3 - 2)` になり、答えが9に変わってしまいます。

## 文は、先頭の単語でわかる

文のほうは、もっと簡単です。`if` で始まればif文、`while` ならwhile文、`int` なら宣言、`{` ならブロック。先頭を見て、それぞれの関数に任せます。`if` の中の文を読むときは、また「文を読む関数」を呼びます。入れ子は、再帰が自然に処理してくれます。この書き方を再帰下降構文解析と呼びます。
@@deep GCCも手書き
構文解析には、文法の表からプログラムを自動生成する道具（yaccなど）もあります。大学の授業ではよく使いますが、GCCやClangのC/C++用の構文解析は、手書きの再帰下降です。間違ったプログラムに対して「セミコロンが足りません」のような親切なエラーを出したり、途中から立ち直って続きを読んだりするには、手で書いたほうが細かく制御できるからです。

ここで使っている「優先順位を登る」方法は、1970年代に知られるようになったもので、プラット構文解析という名前の近い親戚もいます。
@@task
`parser.py` を完成させてください。式の木は次の形です。

| 木 | 意味 |
|---|---|
| `("num", 5)` / `("str", "ab")` / `("var", "x")` | 数、文字列、変数 |
| `("bin", 演算子, 左, 右)` | 2項演算 |
| `("neg", 式)` / `("not", 式)` | `-x` と `!x` |
| `("call", 名前, [引数, ...])` | 関数呼び出し |

文の木は、`("while", 条件, 文)` `("if", 条件, 文, elseの文かNone)` `("return", 式)` `("decl", 名前, 式かNone)` `("assign", 名前, 式)` `("expr", 式)` `("block", [文, ...])` です。

書くのは3か所です。

1. `expr(low)`: 優先順位を登る
2. `unary` の括弧と関数呼び出し
3. `statement` の `if` と `while`
@@code
from lexer import tokenize, CompileError

LEVEL = {"||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6}
KEYWORDS = ("int", "if", "else", "while", "return")

class Parser:
    def __init__(self, source):
        self.toks = tokenize(source)
        self.i = 0

    # ---- 単語を1つずつ見る道具 ----
    def peek(self):
        return self.toks[self.i]

    def next(self):
        t = self.toks[self.i]
        self.i += 1
        return t

    def at(self, value):
        """次の単語が value か（文字列リテラルとは区別する）"""
        t = self.peek()
        return t.value == value and t.kind in ("op", "name")

    def accept(self, value):
        """次が value なら読み進めて True"""
        if self.at(value):
            self.i += 1
            return True
        return False

    def expect(self, value):
        if not self.accept(value):
            t = self.peek()
            raise CompileError("「%s」が必要ですが「%s」があります" % (value, t.value or "ファイルの終わり"), t.line)

    def name(self):
        t = self.next()
        if t.kind != "name" or t.value in KEYWORDS:
            raise CompileError("名前が必要ですが「%s」があります" % t.value, t.line)
        return t.value

    # ---- 式 ----
    def expr(self, low=1):
        left = self.unary()
<<<
        # TODO: 次の単語が LEVEL にある op で、強さが low 以上の間、繰り返す
===
        while self.peek().kind == "op" and LEVEL.get(self.peek().value, 0) >= low:
            op = self.next().value
            right = self.expr(LEVEL[op] + 1)
            left = ("bin", op, left, right)
>>>
        return left

    def unary(self):
        t = self.next()
        if t.kind == "op" and t.value == "-":
            return ("neg", self.unary())
        if t.kind == "op" and t.value == "!":
            return ("not", self.unary())
        if t.kind == "num":
            return ("num", t.value)
        if t.kind == "str":
            return ("str", t.value)
<<<
        # TODO: "(" 式 ")"
        if t.kind == "name" and t.value not in KEYWORDS:
            return ("var", t.value)   # TODO: 直後が "(" なら関数呼び出し
===
        if t.kind == "op" and t.value == "(":
            e = self.expr()
            self.expect(")")
            return e
        if t.kind == "name" and t.value not in KEYWORDS:
            if not self.accept("("):
                return ("var", t.value)
            args = []
            if not self.accept(")"):
                args.append(self.expr())
                while self.accept(","):
                    args.append(self.expr())
                self.expect(")")
            return ("call", t.value, args)
>>>
        raise CompileError("式が必要ですが「%s」があります" % (t.value or "ファイルの終わり"), t.line)

    # ---- 文 ----
    def statement(self):
        if self.accept("{"):
            body = []
            while not self.accept("}"):
                body.append(self.statement())
            return ("block", body)
        if self.accept("int"):
            name = self.name()
            value = self.expr() if self.accept("=") else None
            self.expect(";")
            return ("decl", name, value)
        if self.accept("return"):
            value = ("num", 0) if self.at(";") else self.expr()
            self.expect(";")
            return ("return", value)
<<<
        # TODO: if "(" 式 ")" 文 [else 文]
        # TODO: while "(" 式 ")" 文
===
        if self.accept("if"):
            self.expect("(")
            cond = self.expr()
            self.expect(")")
            then = self.statement()
            other = self.statement() if self.accept("else") else None
            return ("if", cond, then, other)
        if self.accept("while"):
            self.expect("(")
            cond = self.expr()
            self.expect(")")
            return ("while", cond, self.statement())
>>>
        e = self.expr()
        line = self.peek().line
        if self.accept("="):
            if e[0] != "var":
                raise CompileError("「=」の左には変数を書いてください", line)
            value = self.expr()
            self.expect(";")
            return ("assign", e[1], value)
        self.expect(";")
        return ("expr", e)

    # ---- 関数 ----
    def program(self):
        """[(名前, [引数], 本体), ...]"""
        out = []
        while self.peek().kind != "eof":
            self.expect("int")
            name, params = self.name(), []
            self.expect("(")
            if not self.accept(")"):
                while True:
                    self.expect("int")
                    params.append(self.name())
                    if not self.accept(","):
                        break
                self.expect(")")
            if not self.at("{"):
                self.expect("{")
            out.append((name, params, self.statement()))
        return out

def parse_expr(source):
    p = Parser(source)
    e = p.expr()
    if p.peek().kind != "eof":
        raise CompileError("式の後ろに余分な「%s」があります" % p.peek().value, p.peek().line)
    return e

def parse(source):
    return Parser(source).program()

def show(e, depth=0):
    """木を字下げで表示する"""
    pad = "  " * depth
    if e[0] == "bin":
        print(pad + e[1])
        show(e[2], depth + 1)
        show(e[3], depth + 1)
    else:
        print(pad + " ".join(str(x) for x in e))

if __name__ == "__main__":
    for src in ("1 + 2 * 3", "10 - 3 - 2", "a < b + 1 && !done(a)"):
        print(src)
        show(parse_expr(src), 1)
@@tests
from parser import *

n = lambda v: ("num", v)
v = lambda s: ("var", s)
b = lambda o, x, y: ("bin", o, x, y)

@test("掛け算が足し算より先")
def _():
    eq(parse_expr("1 + 2 * 3"), b("+", n(1), b("*", n(2), n(3))), "1 + 2 * 3")
    eq(parse_expr("1 * 2 + 3"), b("+", b("*", n(1), n(2)), n(3)), "1 * 2 + 3")

@test("同じ強さは左から")
def _():
    eq(parse_expr("10 - 3 - 2"), b("-", b("-", n(10), n(3)), n(2)), "10 - 3 - 2")
    eq(parse_expr("8 / 4 * 2"), b("*", b("/", n(8), n(4)), n(2)), "8 / 4 * 2")

@test("括弧と単項演算子")
def _():
    eq(parse_expr("(1 + 2) * 3"), b("*", b("+", n(1), n(2)), n(3)), "(1 + 2) * 3")
    eq(parse_expr("-x * 2"), b("*", ("neg", v("x")), n(2)), "-x * 2")
    eq(parse_expr("!(a == b)"), ("not", b("==", v("a"), v("b"))), "!(a == b)")

@test("比較と論理演算の強さ")
def _():
    eq(parse_expr("a < b + 1 && c == 0 || d"), b("||", b("&&", b("<", v("a"), b("+", v("b"), n(1))), b("==", v("c"), n(0))), v("d")), "a < b + 1 && c == 0 || d")

@test("関数呼び出し")
def _():
    eq(parse_expr("f()"), ("call", "f", []), "f()")
    eq(parse_expr("f(1, g(x) + 2)"), ("call", "f", [n(1), b("+", ("call", "g", [v("x")]), n(2))]), "f(1, g(x) + 2)")

@test("if, else, while")
def _():
    got = parse("int f(int a, int c) { if (a) c = 1; else { c = 2; } while (c) c = c - 1; return c; }")
    eq(len(got), 1, "関数の数")
    name, params, body = got[0]
    eq((name, params), ("f", ["a", "c"]), "名前と引数")
    eq(body, ("block", [("if", v("a"), ("assign", "c", n(1)), ("block", [("assign", "c", n(2))])),
        ("while", v("c"), ("assign", "c", b("-", v("c"), n(1)))), ("return", v("c"))]), "本体")

@test("else はいちばん近い if につく")
def _():
    body = parse("int f() { if (a) if (c) x(); else y(); }")[0][2]
    call = lambda s: ("expr", ("call", s, []))
    eq(body, ("block", [("if", v("a"), ("if", v("c"), call("x"), call("y")), None)]), "入れ子の if")

@test("文法の間違いを断る")
def _():
    for src in ("int f() { return 1 }", "int f() { x = (1 + 2; }", "int f() { 1 = 2; }", "int f() { while 1; }", "int f() {"):
        raises(CompileError, lambda: parse(src), src)
@@hint
`expr` のループの条件は `self.peek().kind == "op" and LEVEL.get(self.peek().value, 0) >= low` です。`)` や `;` は `LEVEL` にないので強さ0になり、そこで自然に止まります。
@@hint
関数呼び出しは、名前の直後に `self.accept("(")` が成り立つかで見分けます。引数がないとき（すぐ `)`）を先に調べてください。
@@hint
`if` は、「( を期待、式、) を期待、文、`else` があればもう1つ文」です。入れ子のelseが近いほうのifにつくのは、内側の `statement` が先に `else` を読むからで、特別な処理は要りません。
@@quiz
ループの中で `self.expr(LEVEL[op] + 1)` の代わりに `self.expr(LEVEL[op])` と書くと、`10 - 3 - 2` の結果はどうなりますか？
- [ ] 5のまま変わらない
- [x] 9になる
- [ ] 無限ループになる
> 右側が「3 − 2」まで飲み込むので、10 − (3 − 2) = 9 です。代入のように右から結びつく演算子では、わざとこちらの書き方をします。
