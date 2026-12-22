@@goal プログラムごとに別々のメモリを見せる、アドレス変換の仕組みを作ります。
@@body
前のレッスンのOSには、大きな穴があります。どのプロセスも**同じメモリ**を見ているので、隣のプロセスの変数を書き換えられます。

仮想メモリは、これを根本から解決します。プログラムが使う番地（**仮想アドレス**）と、実際のメモリの番地（**物理アドレス**）を切り離し、間に変換表をはさみます。変換表はプロセスごとに別なので、2つのプロセスが同じ0x10000番地を読んでも、行き先は違います。他人のメモリは、「禁止されている」のではなく、**指し示す番地が存在しない**のです。

## 4KBごとの変換表

1バイトごとに行き先を記録したら、表がメモリより大きくなります。そこで、4096バイトをひとまとめにして**ページ**と呼び、ページごとに行き先を決めます。

それでも、32ビットの番地全体には約100万ページあります。1項目4バイトなら、プロセスごとに4MBの表が必要です。ほとんどのプログラムは番地のごく一部しか使わないので、もったいない。

そこで表を**2段**にします。RISC-Vの32ビット用の方式は、Sv32といいます。

{{w:mmu}}

1. 仮想アドレスの上10ビット（VPN1）で、1段目の表を引く → 2段目の表の場所がわかる
2. 次の10ビット（VPN0）で、2段目の表を引く → 物理ページの番号がわかる
3. 下の12ビット（オフセット）は、そのまま使う

使っていない範囲は、1段目の項目を「無効」にしておけば、2段目の表がいりません。表そのものも1つ1024項目 × 4バイトで、ちょうど1ページです。

## 項目の中身

表の1項目（PTE）は32ビットです。

| ビット | 名前 | 意味 |
|---|---|---|
| 0 | V | 有効 |
| 1, 2, 3 | R, W, X | 読める、書ける、実行できる |
| 4 | U | ユーザーモードから使える |
| 6, 7 | A, D | 使われた、書かれた |
| 10〜31 | PPN | 物理ページ番号（物理アドレス ÷ 4096） |

VだけでR・W・Xがすべて0なら、「次の段の表を指している」という意味です。

許可のないことをすると、CPUは**ページフォールト**という例外を起こし、OSに判断を任せます。

## TLB

このままだと、メモリを1回読むたびに、表を引くために2回余計に読むことになります。そこでCPUは、最近の変換結果を小さなキャッシュに覚えます。これが**TLB**です。前に作ったキャッシュと同じ考えです。表を書き換えたら、古い控えを捨てなければなりません（`sfence.vma` 命令）。
@@deep ページフォールトは、エラーとは限らない
OSは、フォールトを便利に使います。

- **デマンドページング**: プログラムを起動するとき、ファイルを全部は読みません。表を無効のままにしておき、触られてフォールトが起きたページだけを読みます。大きなアプリがすぐ起動するのは、このためです。
- **コピーオンライト**: プロセスを複製するとき、メモリをコピーせず、両方から同じ物理ページを「読むだけ」で共有します。どちらかが書いてフォールトが起きたら、そこで初めてコピーします。
- **スワップ**: 長く使われていないページをディスクに追い出し、触られたら読み戻します。項目のAビットは、「最近使われたか」を知るためのものです。
@@deep 64ビットの世界
64ビットのCPUでは、表を3〜5段にします。RISC-VのSv39は3段で512GB、x86-64は4段で256TBまで扱えます。段が増えるほど、TLBに外れたときが遅くなるので、2MBや1GBの大きなページも使えるようになっています。Sv32でも、1段目の項目にR・W・Xを立てると、4MBの大きなページになります（この部品では扱いません）。
@@task
`mmu.py` を完成させてください。表は、前に作った `RAM` の中に置きます。

1. `split_va(va)`: `(VPN1, VPN0, オフセット)` に分ける
2. `make_pte(pa, flags)`: 物理アドレスとフラグから、PTEを作る
3. `MMU.walk(va)`: 2段の表を引いて、PTEを返す。無効なら `PageFault`
4. `MMU.translate(va, access)`: `access` は `R`、`W`、`X` のどれか。TLBを先に調べ、なければ `walk` する。許可がなければ `PageFault`。物理アドレスを返す
5. `MMU.map(va, pa, flags)`: 変換を1つ追加する。2段目の表がなければ `new_page()` で作る
@@code
from ram import RAM

V, R, W, X, U = 1, 2, 4, 8, 16
PAGE = 4096

class PageFault(Exception):
    def __init__(self, va, why):
        super().__init__("ページフォールト 0x%08x: %s" % (va, why))
        self.va = va

def split_va(va):
    """仮想アドレス -> (VPN1, VPN0, オフセット)"""
<<<
    return 0, 0, 0                # TODO: 上から 10, 10, 12 ビット
===
    return va >> 22, (va >> 12) & 1023, va & 4095
>>>

def make_pte(pa, flags):
<<<
    return 0                      # TODO: PPN をビット10から。V も立てる
===
    return (pa >> 12) << 10 | flags | V
>>>

def pte_pa(pte):
    """PTE が指す物理ページの先頭番地"""
    return (pte >> 10) << 12

class PageAllocator:
    """物理メモリの空きページを、端から順に配る"""
    def __init__(self, ram, start):
        self.ram, self.next = ram, start

    def new_page(self):
        pa = self.next
        self.next += PAGE
        for a in range(pa, pa + PAGE, 4):
            self.ram.store(a, 4, 0)
        return pa

class MMU:
    def __init__(self, ram, alloc):
        self.ram = ram
        self.alloc = alloc
        self.root = alloc.new_page()     # 1段目の表
        self.tlb = {}                    # 仮想ページ番号 -> PTE
        self.hits = self.misses = 0

    def walk(self, va):
        """表を2段引いて、PTE を返す"""
        vpn1, vpn0, _ = split_va(va)
<<<
        # TODO: 1段目を読む。V がなければ PageFault
        # TODO: 2段目を読む。V がなければ PageFault
        return 0
===
        first = self.ram.load(self.root + 4 * vpn1, 4)
        if not first & V:
            raise PageFault(va, "1段目の項目が無効です")
        pte = self.ram.load(pte_pa(first) + 4 * vpn0, 4)
        if not pte & V:
            raise PageFault(va, "2段目の項目が無効です")
        return pte
>>>

    def translate(self, va, access):
        """仮想アドレス -> 物理アドレス。access は R, W, X のどれか"""
        vpn = va >> 12
<<<
        # TODO: self.tlb にあれば hits を増やす。なければ misses を増やし、walk して覚える
        # TODO: PTE に access のビットがなければ PageFault
        return va
===
        pte = self.tlb.get(vpn)
        if pte is None:
            self.misses += 1
            pte = self.tlb[vpn] = self.walk(va)
        else:
            self.hits += 1
        if not pte & access:
            raise PageFault(va, "許可がありません")
        return pte_pa(pte) | va & 4095
>>>

    def map(self, va, pa, flags):
        """仮想ページ va を、物理ページ pa につなぐ"""
        vpn1, vpn0, _ = split_va(va)
<<<
        # TODO: 1段目の項目が無効なら、2段目の表を作ってつなぐ（flags は 0）
        # TODO: 2段目に PTE を書き、古い TLB の控えを捨てる
===
        at = self.root + 4 * vpn1
        first = self.ram.load(at, 4)
        if not first & V:
            first = make_pte(self.alloc.new_page(), 0)
            self.ram.store(at, 4, first)
        self.ram.store(pte_pa(first) + 4 * vpn0, 4, make_pte(pa, flags))
        self.tlb.pop(va >> 12, None)
>>>

    # ---- プログラムから見たメモリ ----
    def load(self, va, size):
        return self.ram.load(self.translate(va, R), size)

    def store(self, va, size, value):
        self.ram.store(self.translate(va, W), size, value)

if __name__ == "__main__":
    ram = RAM(256 * 1024, 0x80000000)
    alloc = PageAllocator(ram, 0x80000000)
    a, b = MMU(ram, alloc), MMU(ram, alloc)          # 2つのプロセス
    a.map(0x10000, alloc.new_page(), R | W)
    b.map(0x10000, alloc.new_page(), R | W)
    a.store(0x10000, 4, 1111)
    b.store(0x10000, 4, 2222)
    for name, m in (("A", a), ("B", b)):
        print("プロセス%s: 0x10000 番地 -> 物理 0x%08x, 中身は %d" % (name, m.translate(0x10000, R), m.load(0x10000, 4)))
    try:
        a.load(0x20000, 4)
    except PageFault as e:
        print(e)
    print("使った物理メモリ: %d ページ" % ((alloc.next - 0x80000000) // PAGE))
@@tests
from harness import test, eq, eqx, ok, raises
from mmu import *

def fresh():
    ram = RAM(512 * 1024, 0x80000000)
    alloc = PageAllocator(ram, 0x80000000)
    return ram, alloc, MMU(ram, alloc)

@test("仮想アドレスを 10・10・12 ビットに分ける")
def _():
    eq(split_va(0x00000000), (0, 0, 0), "0x00000000")
    eq(split_va(0x00401abc), (1, 1, 0xabc), "0x00401abc")
    eq(split_va(0xffffffff), (1023, 1023, 4095), "0xffffffff")

@test("PTE の PPN とフラグ")
def _():
    eqx(make_pte(0x80005000, R | W), 0x20001407, "make_pte(0x80005000, R|W)")
    eqx(pte_pa(make_pte(0x80005000, R)), 0x80005000, "元の番地")
    eqx(make_pte(0x80005000, 0) & 15, V, "flags が 0 のとき")

@test("手で作った表を、2段引ける")
def _():
    ram, alloc, m = fresh()
    second = alloc.new_page()
    ram.store(m.root + 4 * 3, 4, (second >> 12) << 10 | V)
    ram.store(second + 4 * 5, 4, (0x80030000 >> 12) << 10 | V | R)
    eqx(m.translate(0x00c05123, R), 0x80030123, "0x00c05123 の行き先")

@test("map したページだけが使える")
def _():
    ram, alloc, m = fresh()
    page = alloc.new_page()
    m.map(0x40000000, page, R | W)
    m.store(0x40000ffc, 4, 77)
    eq(ram.load(page + 0xffc, 4), 77, "物理メモリの中身")
    eq(m.load(0x40000ffc, 4), 77, "読み戻した値")
    raises(PageFault, lambda: m.load(0x40001000, 4), "隣のページ")
    raises(PageFault, lambda: m.load(0x00000000, 4), "0番地")

@test("許可のない使い方を止める")
def _():
    ram, alloc, m = fresh()
    m.map(0x1000, alloc.new_page(), R)
    m.map(0x2000, alloc.new_page(), R | X)
    m.load(0x1000, 4)
    raises(PageFault, lambda: m.store(0x1000, 4, 1), "読むだけのページへの書き込み")
    raises(PageFault, lambda: m.translate(0x1000, X), "実行できないページの実行")
    m.translate(0x2000, X)

@test("近くのページは、2段目の表を共有する")
def _():
    ram, alloc, m = fresh()
    page = alloc.new_page()
    before = alloc.next
    m.map(0x1000, page, R)
    m.map(0x2000, page, R)
    m.map(0x3ff000, page, R)
    eq((alloc.next - before) // PAGE, 1, "作った2段目の表の数")
    m.map(0x400000, page, R)
    eq((alloc.next - before) // PAGE, 2, "4MB離れた番地も使ったあとの数")

@test("プロセスごとに別の世界が見える")
def _():
    ram, alloc, a = fresh()
    b = MMU(ram, alloc)
    a.map(0x10000, alloc.new_page(), R | W)
    b.map(0x10000, alloc.new_page(), R | W)
    a.store(0x10000, 4, 1)
    b.store(0x10000, 4, 2)
    eq((a.load(0x10000, 4), b.load(0x10000, 4)), (1, 2), "A と B の 0x10000 番地")

@test("TLB が効き、map し直すと古い控えが消える")
def _():
    ram, alloc, m = fresh()
    p, q = alloc.new_page(), alloc.new_page()
    m.map(0x5000, p, R)
    for i in range(10):
        m.load(0x5000 + 4 * i, 4)
    eq((m.hits, m.misses), (9, 1), "(hits, misses)")
    m.map(0x5000, q, R)
    eqx(m.translate(0x5000, R), q, "つなぎ直したあとの行き先")
@@hint
`split_va` は `va >> 22`、`(va >> 12) & 1023`、`va & 4095`。PTEは `(pa >> 12) << 10 | flags | V` です。
@@hint
`walk`: `first = self.ram.load(self.root + 4 * vpn1, 4)` で1段目を読み、Vを調べます。2段目の表の場所は `pte_pa(first)`、項目は `pte_pa(first) + 4 * vpn0` にあります。
@@hint
`map` で2段目の表を作るときは、`make_pte(self.alloc.new_page(), 0)` を1段目に書きます。R・W・Xが0なら「次の段を指す」という意味です。最後に `self.tlb.pop(va >> 12, None)` を忘れずに。
@@quiz
C言語でNULLポインタを読むと、多くのOSではすぐ「Segmentation fault」で止まります。なぜ0番地で必ず止まるのですか？
- [ ] 0番地にはメモリの部品がついていないから
- [x] OSが、0番地のページをわざと無効のままにしているから
- [ ] コンパイラが検査の命令を入れているから
> 0番地付近のページを、どのプロセスでもつながないと決めておけば、NULLを読んだ瞬間にページフォールトが起きます。OSは、それが正当な使い方でないと判断して、プロセスを終わらせます。
