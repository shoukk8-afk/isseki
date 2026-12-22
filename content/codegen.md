@@goal 構文木からアセンブリを作ります。自分のコンパイラ・アセンブラ・CPUだけで、Cのプログラムが動きます。
@@body
木ができれば、あとは**下から順に命令を出していく**だけです。

## スタックマシンという考え方

レジスタの割り当ては難しい問題なので、ここでは避けて通ります。約束を1つだけ決めます。

> 式のコードを実行し終わると、答えは必ずa0に入っている。

`左 + 右` は、次のように作れます。

1. 左のコードを出す（答えがa0に入る）
2. a0をスタックに積む
3. 右のコードを出す（答えがa0に入る）
4. a0をa1に移し、スタックから左の答えをa0に戻す
5. `add a0, a0, a1`

左や右がどれほど複雑でも、約束さえ守られていれば正しく動きます。実際に、どんなコードが出るか見てください。

{{w:codegen}}

効率は悪いです。`1 + 2` のために何度もメモリを往復します。でも、**正しい**。まず正しく動くものを作り、それから速くするのが、コンパイラ作りの定石です。

## 変数は、スタックの決まった場所

関数に入ったときに、変数の数だけスタックに場所を取ります。s0（別名fp）に関数の入口でのspを覚えておき、「s0から何バイト下」と場所を決めれば、計算の途中でspが動いても変数を見失いません。

| 場所 | 中身 |
|---|---|
| s0 − 4 | 帰り先（ra） |
| s0 − 8 | 呼び出し元のs0 |
| s0 − 12 | 1つめの変数（引数も含む） |
| s0 − 16 | 2つめの変数 |

## 条件と繰り返し

```
while (条件) 文          .L1:
                            条件のコード
                            beqz a0, .L2
                            文のコード
                            j .L1
                         .L2:
```

ラベルは、毎回新しい番号を付けて、重ならないようにします。

`&&` と `||` には、短絡評価という決まりがあります。`a && b` は、aが0ならbを**計算してはいけません**。だから普通の2項演算とは別に、分岐を使ったコードを出します。
@@deep 速いコードを作るには
本物のコンパイラは、木からすぐアセンブリを出さず、いったん中間表現（IR）に変えます。LLVMでは、すべての変数が一度だけ代入される形（SSA）です。この形にすると、使われない計算を消す、同じ計算をまとめる、ループの外に出せる計算を動かす、といった変形が、安全に繰り返せます。

レジスタの割り当ては、「同時に生きている変数どうしを線で結び、隣り合う点が違う色になるように塗る」という、地図の塗り分けと同じ問題に置き換えられます。色の数がレジスタの数です。塗りきれなかった変数だけを、スタックに追い出します。
@@task
`codegen.py` を完成させてください。`self.out(...)` でアセンブリを1行出します。`push()` と `pop("a1")` は用意してあります。

1. `expr` の `bin`: 左右を計算し、`BIN` の表の命令を出す
2. `expr` の `call`: 引数を順に計算して積み、**逆順に**a(n−1)からa0へ取り出して `call`
3. `stmt` の `while`: 上の図のとおり

`if` や `&&` の作り方は、見本として書いてあります。
@@code
from parser import parse
from lexer import CompileError

# a0 と a1 から a0 を作る命令
BIN = {
    "+": ["add a0, a0, a1"], "-": ["sub a0, a0, a1"], "*": ["mul a0, a0, a1"],
    "/": ["div a0, a0, a1"], "%": ["rem a0, a0, a1"],
    "<": ["slt a0, a0, a1"], ">": ["slt a0, a1, a0"],
    "<=": ["slt a0, a1, a0", "xori a0, a0, 1"], ">=": ["slt a0, a0, a1", "xori a0, a0, 1"],
    "==": ["sub a0, a0, a1", "seqz a0, a0"], "!=": ["sub a0, a0, a1", "snez a0, a0"],
}

def quote(s):
    out = '"'
    for c in s:
        out += {"\n": "\\n", "\t": "\\t", "\r": "\\r", "\0": "\\0", '"': '\\"', "\\": "\\\\"}.get(c, c)
    return out + '"'

class Codegen:
    def __init__(self):
        self.lines = []
        self.strings = []
        self.labels = 0
        self.vars = {}

    def out(self, s):
        self.lines.append("    " + s)

    def mark(self, label):
        self.lines.append(label + ":")

    def new_label(self):
        self.labels += 1
        return ".L%d" % self.labels

    def push(self):
        self.out("addi sp, sp, -16")
        self.out("sw a0, 0(sp)")

    def pop(self, reg):
        self.out("lw %s, 0(sp)" % reg)
        self.out("addi sp, sp, 16")

    def place(self, name):
        """変数の場所（s0 からの距離）"""
        if name not in self.vars:
            raise CompileError("%s の中で、変数 %s は宣言されていません" % (self.func, name), 0)
        return "%d(s0)" % self.vars[name]

    # ---- 式: 答えは必ず a0 に入る ----
    def expr(self, e):
        kind = e[0]
        if kind == "num":
            self.out("li a0, %d" % e[1])
        elif kind == "str":
            self.strings.append(e[1])
            self.out("la a0, .Lstr%d" % (len(self.strings) - 1))
        elif kind == "var":
            self.out("lw a0, " + self.place(e[1]))
        elif kind == "neg":
            self.expr(e[1])
            self.out("neg a0, a0")
        elif kind == "not":
            self.expr(e[1])
            self.out("seqz a0, a0")
        elif kind == "bin" and e[1] in ("&&", "||"):
            end = self.new_label()
            self.expr(e[2])
            self.out("snez a0, a0")
            self.out(("beqz" if e[1] == "&&" else "bnez") + " a0, " + end)
            self.expr(e[3])
            self.out("snez a0, a0")
            self.mark(end)
        elif kind == "bin":
<<<
            pass  # TODO: 左 → 積む → 右 → a1 に移す → a0 に取り出す → BIN の命令
===
            self.expr(e[2])
            self.push()
            self.expr(e[3])
            self.out("mv a1, a0")
            self.pop("a0")
            for s in BIN[e[1]]:
                self.out(s)
>>>
        elif kind == "call":
<<<
            pass  # TODO
===
            for a in e[2]:
                self.expr(a)
                self.push()
            for i in range(len(e[2]) - 1, -1, -1):
                self.pop("a%d" % i)
            self.out("call " + e[1])
>>>

    # ---- 文 ----
    def stmt(self, s):
        kind = s[0]
        if kind == "block":
            for x in s[1]:
                self.stmt(x)
        elif kind == "expr":
            self.expr(s[1])
        elif kind == "decl":
            if s[2] is not None:
                self.expr(s[2])
                self.out("sw a0, " + self.place(s[1]))
        elif kind == "assign":
            self.expr(s[2])
            self.out("sw a0, " + self.place(s[1]))
        elif kind == "return":
            self.expr(s[1])
            self.out("j .Lret_" + self.func)
        elif kind == "if":
            other, end = self.new_label(), self.new_label()
            self.expr(s[1])
            self.out("beqz a0, " + other)
            self.stmt(s[2])
            self.out("j " + end)
            self.mark(other)
            if s[3]:
                self.stmt(s[3])
            self.mark(end)
        elif kind == "while":
<<<
            pass  # TODO
===
            top, end = self.new_label(), self.new_label()
            self.mark(top)
            self.expr(s[1])
            self.out("beqz a0, " + end)
            self.stmt(s[2])
            self.out("j " + top)
            self.mark(end)
>>>

    def find_vars(self, s, names):
        """関数の中で宣言された変数を集める"""
        if s[0] == "decl":
            if s[1] in names:
                raise CompileError("%s の中で、%s が2回宣言されています" % (self.func, s[1]), 0)
            names.append(s[1])
        for x in (s[1] if s[0] == "block" else s[2:]):
            if isinstance(x, tuple) and x[0] in ("block", "decl", "if", "while"):
                self.find_vars(x, names)

    def function(self, name, params, body):
        self.func = name
        names = list(params)
        self.find_vars(body, names)
        self.vars = {n: -12 - 4 * i for i, n in enumerate(names)}
        frame = (8 + 4 * len(names) + 15) // 16 * 16
        self.mark(name)
        self.out("addi sp, sp, -%d" % frame)
        self.out("sw ra, %d(sp)" % (frame - 4))
        self.out("sw s0, %d(sp)" % (frame - 8))
        self.out("addi s0, sp, %d" % frame)
        for i, p in enumerate(params):
            self.out("sw a%d, %s" % (i, self.place(p)))
        self.stmt(body)
        self.out("li a0, 0")
        self.mark(".Lret_" + name)
        self.out("lw ra, %d(sp)" % (frame - 4))
        self.out("lw s0, %d(sp)" % (frame - 8))
        self.out("addi sp, sp, %d" % frame)
        self.out("ret")

def compile_c(source):
    g = Codegen()
    g.lines.append(".text")
    for name, params, body in parse(source):
        g.function(name, params, body)
    if g.strings:
        g.lines.append(".section .rodata")
        for i, s in enumerate(g.strings):
            g.lines.append(".Lstr%d: .asciz %s" % (i, quote(s)))
        g.lines.append(".text")
    return "\n".join(g.lines) + "\n"

def run_c(source, limit=300000):
    """自分のコンパイラ → 自分のアセンブラ → 自分のCPU。main の戻り値を返す"""
    from asm import assemble
    from cpu import CPU
    from ram import RAM
    code, labels = assemble("_start:\n    call main\n    ecall\n" + compile_c(source))
    ram = RAM(65536, 0x80000000)
    ram.data[0:len(code)] = code
    cpu = CPU(ram)
    cpu.regs.write(2, 0x80010000)
    cpu.run(limit)
    if not cpu.halted:
        raise RuntimeError("%d 命令実行しても終わりませんでした" % limit)
    v = cpu.regs.read(10)
    return v - (1 << 32) if v >> 31 else v

FIB = """
int fib(int n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}
int main() { return fib(10); }
"""

if __name__ == "__main__":
    print(compile_c("int main() { return 1 + 2 * 3; }"))
    print("fib(10) =", run_c(FIB))
@@tests
from codegen import *

def ret(e):
    return run_c("int main() { return %s; }" % e)

@test("四則演算")
def _():
    for e, y in (("1 + 2 * 3", 7), ("10 - 3 - 2", 5), ("(1 + 2) * (3 + 4)", 21), ("-7 / 2", -3), ("-7 % 3", -1), ("100 / 7 % 5", 4)):
        eq(ret(e), y, e)

@test("比較と論理演算")
def _():
    for e, y in (("3 < 5", 1), ("5 < 3", 0), ("3 >= 3", 1), ("4 <= 3", 0), ("2 == 2", 1), ("2 != 2", 0), ("!5", 0), ("1 && 2", 1), ("0 || 0", 0), ("0 || 7", 1)):
        eq(ret(e), y, e)

@test("変数と while")
def _():
    eq(run_c("int main() { int i = 1; int s = 0; while (i <= 10) { s = s + i; i = i + 1; } return s; }"), 55, "1から10までの和")
    eq(run_c("int main() { int i = 5; while (0) i = 9; return i; }"), 5, "1回も回らない while")

@test("関数の引数の順番")
def _():
    eq(run_c("int f(int a, int b, int c) { return a * 100 + b * 10 + c; } int main() { return f(1, 2, 3); }"), 123, "f(1, 2, 3)")
    eq(run_c("int sub(int a, int b) { return a - b; } int main() { return sub(10, sub(5, 2)); }"), 7, "sub(10, sub(5, 2))")

@test("再帰")
def _():
    eq(run_c(FIB), 55, "fib(10)")

@test("短絡評価")
def _():
    eq(run_c("int bad() { int x = 1; while (x) x = 1; return 0; } int main() { if (0 && bad()) return 1; if (1 || bad()) return 2; return 3; }"), 2, "0 && bad() と 1 || bad()")

@test("素数を数える")
def _():
    eq(run_c("""
int prime(int n) { int d = 2; while (d * d <= n) { if (n % d == 0) return 0; d = d + 1; } return n > 1; }
int main() { int n = 0; int c = 0; while (n < 60) { if (prime(n)) c = c + 1; n = n + 1; } return c; }"""), 17, "60未満の素数の個数")

@test("宣言していない変数を断る")
def _():
    raises(CompileError, lambda: compile_c("int main() { return y; }"), "宣言していない y")
@@hint
`bin` は、`self.expr(e[2])`、`self.push()`、`self.expr(e[3])`、`self.out("mv a1, a0")`、`self.pop("a0")` の順です。最後に `for s in BIN[e[1]]: self.out(s)`。
@@hint
`call` は、引数を左から計算して積むと、最後の引数がいちばん上にあります。だから取り出すのは、`for i in range(len(args) - 1, -1, -1): self.pop("a%d" % i)` と逆順になります。
@@hint
`while` には、先頭と終わりの2つのラベルが必要です。`top, end = self.new_label(), self.new_label()` としてから、図のとおりに並べます。
@@quiz
引数を、計算しながら直接a0、a1と入れていくと、`f(1, g(2))` で何が起きますか？
- [ ] 何も問題ない
- [x] g(2)を呼ぶときにa0が上書きされ、1が失われる
- [ ] gの戻り値がa1に入ってしまう
> aレジスタは呼び出しで壊れる側です。全部の引数を計算してスタックに置いてから、最後にまとめてレジスタに移すと安全です。
