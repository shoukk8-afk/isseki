@@goal ただの256バイトの箱の列から、フォルダとファイルのある世界を作ります。
@@body
電源を切ると、メモリの中身は消えます。残しておきたいものは、ディスクに書きます。

ところが、ディスクにできるのは「番号を指定して、決まった大きさの箱（**ブロック**）を読み書きする」ことだけです。名前も、フォルダも、ファイルの長さもありません。それらはすべて、**ファイルシステム**というソフトウェアが作り出しています。

## ディスクの使い方を決める

ここでは1ブロック256バイト、全部で1024ブロック（256KB）のディスクを使います。作り方は、1970年代のUNIX以来の基本形です。

| ブロック | 中身 |
|---|---|
| 0 | スーパーブロック: 「これは自分の形式のディスクだ」という印 |
| 1 | ビットマップ: どのブロックが使用中か、1ビットずつ |
| 2〜9 | inodeの表 |
| 10〜 | ファイルの中身 |

{{w:fs}}

## inode：ファイルの正体

1つのファイルには、32バイトの**inode**が1つあります。

| 位置 | 大きさ | 意味 |
|---|---|---|
| 0 | 2 | 種類（0 = 空き、1 = ファイル、2 = フォルダ） |
| 2 | 2 | 予備 |
| 4 | 4 | 大きさ（バイト） |
| 8 | 2 × 12 | 中身が入っているブロックの番号 |

ブロック番号は12個しか書けません。そのままでは、最大3KBです。そこで、最初の11個は中身を直接指し、最後の1個は「**番号だけが並んだブロック**」を指すことにします。1ブロックに番号が128個入るので、最大で (11 + 128) × 256 = 35,584バイトまで扱えます。

小さいファイルは速く、大きいファイルも扱える。この「間接ブロック」を2段、3段と重ねて、UNIXは巨大なファイルに対応しました。

inodeに**名前がない**ことに注目してください。

## フォルダは、名前と番号の表

フォルダの正体は、「名前 → inode番号」の表が入った、ただのファイルです。1項目を32バイト（番号2バイト、名前30バイト）とします。

`/bin/sh` を開くには、こうたどります。

1. ルートフォルダ（inode 0と決めてある）の中身を読み、`bin` を探す → 番号がわかる
2. その番号のフォルダの中身を読み、`sh` を探す → 番号がわかる
3. その番号のinodeが、目的のファイル
@@deep 書いている途中で電源が切れたら
ファイルに1ブロック追記するには、ビットマップ、中身、inodeの3か所を書き換えます。途中で電源が切れると、「使用中なのに誰も使っていないブロック」や、もっと悪いと「2つのファイルが同じブロックを使う」状態が残ります。

ext4やNTFSは**ジャーナリング**を使います。まず「これからこう書き換える」という予定を別の場所に書き、書き終えた印をつけてから、本来の場所を書き換えます。再起動したとき、印のある予定は最初からやり直し、印のないものは捨てます。どちらでも、中途半端は残りません。

ZFSやbtrfs、APFSは、元のブロックを上書きせず、新しい場所に書いてから、最後に根元の1か所を切り替えます。昔の状態を残しておくスナップショットも、この方式なら簡単です。
@@deep ファイルを消しても、中身は消えない
`remove` がするのは、名前の項目を消し、ビットマップに「空き」と書くことだけです。中身のブロックは、次に誰かが使うまで、そのまま残ります。消したファイルを復元できることがあるのも、パソコンを処分する前に全体の消去が必要なのも、これが理由です。
@@task
`fs.py` を完成させてください。ディスクとinodeの読み書きは用意してあります。

1. `alloc_block()`: ビットマップから空いているブロックを探し、使用中の印をつけ、中身を0で埋めて、番号を返す。空きがなければ `FSError`
2. `block_of(ino, i, make)`: ファイルの `i` 番目のブロックの番号を返す。`make` が真なら、なければ割り当てる。11番目からは間接ブロックを使う
3. `lookup(dir_no, name)`: フォルダから名前を探し、inode番号を返す。なければ `None`
4. `resolve(path)`: `/a/b/c` をたどって、inode番号を返す。なければ `FSError`
@@code
import struct

BSIZE, NBLOCKS = 256, 1024
INODE_START, INODE_BLOCKS, DATA_START = 2, 8, 10
NINODES = INODE_BLOCKS * BSIZE // 32
MAGIC = b"ISSEKIFS"
FREE, FILE, DIR = 0, 1, 2
NDIRECT = 11
PER_BLOCK = BSIZE // 2                  # 間接ブロックに入る番号の数

class FSError(Exception):
    pass

class Disk:
    """番号で読み書きする箱の列。できるのはこれだけ"""
    def __init__(self, image=None):
        self.data = bytearray(image) if image else bytearray(BSIZE * NBLOCKS)
        self.reads = self.writes = 0

    def read(self, n):
        self.reads += 1
        return bytearray(self.data[n * BSIZE:(n + 1) * BSIZE])

    def write(self, n, block):
        self.writes += 1
        self.data[n * BSIZE:(n + 1) * BSIZE] = block

class Inode:
    def __init__(self, no, raw):
        v = struct.unpack("<HHI12H", raw)
        self.no, self.kind, self.size, self.blocks = no, v[0], v[2], list(v[3:])

    def pack(self):
        return struct.pack("<HHI12H", self.kind, 0, self.size, *self.blocks)

class FS:
    def __init__(self, disk):
        self.disk = disk

    def format(self):
        self.disk.write(0, MAGIC + bytes(BSIZE - len(MAGIC)))
        used = bytearray(BSIZE)
        for n in range(DATA_START):
            used[n >> 3] |= 1 << (n & 7)
        self.disk.write(1, used)
        for n in range(INODE_BLOCKS):
            self.disk.write(INODE_START + n, bytes(BSIZE))
        root = self.inode(0)
        root.kind = DIR
        self.save(root)
        return self

    # ---- ブロック ----
    def alloc_block(self):
        """空いているブロックを1つ確保して、番号を返す"""
<<<
        # TODO: ブロック1を読み、NBLOCKS 個のビットから 0 を探す
        # TODO: 1 にして書き戻し、そのブロックを 0 で埋める
        raise FSError("ディスクがいっぱいです")
===
        used = self.disk.read(1)
        for n in range(NBLOCKS):
            if not used[n >> 3] >> (n & 7) & 1:
                used[n >> 3] |= 1 << (n & 7)
                self.disk.write(1, used)
                self.disk.write(n, bytes(BSIZE))
                return n
        raise FSError("ディスクがいっぱいです")
>>>

    def free_block(self, n):
        used = self.disk.read(1)
        used[n >> 3] &= ~(1 << (n & 7))
        self.disk.write(1, used)

    # ---- inode ----
    def inode(self, no):
        block = self.disk.read(INODE_START + no // 8)
        at = no % 8 * 32
        return Inode(no, bytes(block[at:at + 32]))

    def save(self, ino):
        n, at = INODE_START + ino.no // 8, ino.no % 8 * 32
        block = self.disk.read(n)
        block[at:at + 32] = ino.pack()
        self.disk.write(n, block)

    def new_inode(self, kind):
        for no in range(1, NINODES):
            ino = self.inode(no)
            if ino.kind == FREE:
                ino.kind, ino.size, ino.blocks = kind, 0, [0] * 12
                self.save(ino)
                return ino
        raise FSError("ファイルの数が上限です")

    def block_of(self, ino, i, make=False):
        """ファイルの i 番目のブロックの番号。なければ 0（make なら割り当てる）"""
<<<
        # TODO: i < NDIRECT なら ino.blocks[i]
        # TODO: それ以外は、間接ブロック ino.blocks[NDIRECT] の (i - NDIRECT) 番目
        return 0
===
        if i < NDIRECT:
            if make and ino.blocks[i] == 0:
                ino.blocks[i] = self.alloc_block()
            return ino.blocks[i]
        i -= NDIRECT
        if i >= PER_BLOCK:
            raise FSError("ファイルが大きすぎます")
        if ino.blocks[NDIRECT] == 0:
            if not make:
                return 0
            ino.blocks[NDIRECT] = self.alloc_block()
        table = self.disk.read(ino.blocks[NDIRECT])
        n = table[2 * i] | table[2 * i + 1] << 8
        if make and n == 0:
            n = self.alloc_block()
            table[2 * i], table[2 * i + 1] = n & 255, n >> 8
            self.disk.write(ino.blocks[NDIRECT], table)
        return n
>>>

    # ---- ファイルの中身 ----
    def read_inode(self, ino):
        out = bytearray()
        for i in range((ino.size + BSIZE - 1) // BSIZE):
            out.extend(self.disk.read(self.block_of(ino, i)))
        return bytes(out[:ino.size])

    def write_inode(self, ino, data):
        """中身を全部書き換える"""
        self.truncate(ino)
        for i in range((len(data) + BSIZE - 1) // BSIZE):
            piece = data[i * BSIZE:(i + 1) * BSIZE]
            self.disk.write(self.block_of(ino, i, True), piece + bytes(BSIZE - len(piece)))
        ino.size = len(data)
        self.save(ino)

    def truncate(self, ino):
        for i in range((ino.size + BSIZE - 1) // BSIZE):
            self.free_block(self.block_of(ino, i))
        if ino.blocks[NDIRECT]:
            self.free_block(ino.blocks[NDIRECT])
        ino.size, ino.blocks = 0, [0] * 12

    # ---- フォルダ ----
    def entries(self, dir_no):
        """[(名前, inode番号), ...]"""
        raw = self.read_inode(self.inode(dir_no))
        out = []
        for at in range(0, len(raw), 32):
            name = raw[at + 2:at + 32].split(b"\0")[0].decode()
            if name:
                out.append((name, raw[at] | raw[at + 1] << 8))
        return out

    def set_entries(self, dir_no, items):
        raw = b""
        for name, no in items:
            b = name.encode()
            if not 0 < len(b) <= 29 or b"/" in b:
                raise FSError("使えない名前です: %s" % name)
            raw += struct.pack("<H", no) + b + bytes(30 - len(b))
        self.write_inode(self.inode(dir_no), raw)

    def lookup(self, dir_no, name):
        """フォルダの中から名前を探す。なければ None"""
<<<
        return None               # TODO
===
        for n, no in self.entries(dir_no):
            if n == name:
                return no
        return None
>>>

    def resolve(self, path):
        """パスをたどって inode 番号を返す"""
<<<
        # TODO: 0（ルート）から始め、"/" で区切った名前を1つずつ lookup する
        raise FSError("見つかりません: %s" % path)
===
        no = 0
        for name in path.split("/"):
            if name == "":
                continue
            if self.inode(no).kind != DIR:
                raise FSError("フォルダではありません: %s" % path)
            no = self.lookup(no, name)
            if no is None:
                raise FSError("見つかりません: %s" % path)
        return no
>>>

    # ---- 使う人のための窓口 ----
    def split_path(self, path):
        parts = [p for p in path.split("/") if p]
        if not parts:
            raise FSError("名前がありません")
        return "/" + "/".join(parts[:-1]), parts[-1]

    def create(self, path, kind=FILE):
        parent, name = self.split_path(path)
        dir_no = self.resolve(parent)
        if self.inode(dir_no).kind != DIR:
            raise FSError("フォルダではありません: %s" % parent)
        if self.lookup(dir_no, name) is not None:
            raise FSError("もうあります: %s" % path)
        ino = self.new_inode(kind)
        self.set_entries(dir_no, self.entries(dir_no) + [(name, ino.no)])
        return ino

    def mkdir(self, path):
        self.create(path, DIR)

    def write(self, path, data):
        try:
            ino = self.inode(self.resolve(path))
        except FSError:
            ino = self.create(path)
        if ino.kind != FILE:
            raise FSError("ファイルではありません: %s" % path)
        self.write_inode(ino, data)

    def read(self, path):
        ino = self.inode(self.resolve(path))
        if ino.kind != FILE:
            raise FSError("ファイルではありません: %s" % path)
        return self.read_inode(ino)

    def listdir(self, path):
        return [name for name, no in self.entries(self.resolve(path))]

    def remove(self, path):
        parent, name = self.split_path(path)
        ino = self.inode(self.resolve(path))
        if ino.kind == DIR and self.entries(ino.no):
            raise FSError("空ではないフォルダです: %s" % path)
        self.truncate(ino)
        ino.kind = FREE
        self.save(ino)
        dir_no = self.resolve(parent)
        self.set_entries(dir_no, [e for e in self.entries(dir_no) if e[0] != name])

    def free_count(self):
        used = self.disk.read(1)
        return sum(1 for n in range(NBLOCKS) if not used[n >> 3] >> (n & 7) & 1)

    def tree(self, no=0, depth=0):
        for name, child in self.entries(no):
            ino = self.inode(child)
            print("  " * depth + name + ("/" if ino.kind == DIR else "  (%d バイト)" % ino.size))
            if ino.kind == DIR:
                self.tree(child, depth + 1)

if __name__ == "__main__":
    fs = FS(Disk()).format()
    fs.mkdir("/bin")
    fs.mkdir("/home")
    fs.write("/home/hello.txt", "こんにちは、ディスク\n".encode())
    fs.write("/bin/big", bytes(range(256)) * 20)
    fs.tree()
    print(fs.read("/home/hello.txt").decode(), end="")
    print("空きブロック:", fs.free_count())
    d = fs.disk
    fs2 = FS(Disk(d.data))                  # 電源を入れ直しても、読める
    print("再起動後:", fs2.listdir("/"))
@@tests
from harness import test, eq, ok, raises
from fs import *

def fresh():
    return FS(Disk()).format()

@test("alloc_block は、空いている番号を順に返す")
def _():
    f = fresh()
    a, b = f.alloc_block(), f.alloc_block()
    eq((a, b), (DATA_START, DATA_START + 1), "最初の2回")
    f.free_block(a)
    f.disk.write(a, b"\xff" * BSIZE)
    eq(f.alloc_block(), a, "返したブロックの再利用")
    eq(bytes(f.disk.read(a)), bytes(BSIZE), "割り当てたブロックの中身")

@test("ディスクがいっぱいなら FSError")
def _():
    f = fresh()
    n = 0
    try:
        while n < 2000:
            f.alloc_block()
            n += 1
    except FSError:
        pass
    eq(n, NBLOCKS - DATA_START, "割り当てられた数")

@test("直接ブロックと間接ブロック")
def _():
    f = fresh()
    ino = f.new_inode(FILE)
    eq(f.block_of(ino, 0), 0, "まだないブロック")
    eq(f.block_of(ino, 20), 0, "まだない間接側のブロック")
    seen = [f.block_of(ino, i, True) for i in range(15)]
    eq(len(set(seen)), 15, "違う番号の数")
    eq([f.block_of(ino, i) for i in range(15)], seen, "もう一度たずねた結果")
    ok(ino.blocks[NDIRECT] not in seen and ino.blocks[NDIRECT] != 0, "blocks[11] には、番号の表が入ったブロックを割り当ててください")
    raises(FSError, lambda: f.block_of(ino, NDIRECT + PER_BLOCK, True), "139番目のブロック")

@test("書いて、読み戻せる（小・中・大）")
def _():
    f = fresh()
    for size in (0, 1, 256, 257, 2816, 2817, 20000):
        data = bytes((i * 7 + size) & 255 for i in range(size))
        f.write("/f%d" % size, data)
        ok(f.read("/f%d" % size) == data, "%d バイトのファイルが、書いたとおりに読めません" % size)

@test("lookup は、名前から番号を探す")
def _():
    f = fresh()
    a = f.create("/a").no
    b = f.create("/b").no
    eq((f.lookup(0, "a"), f.lookup(0, "b"), f.lookup(0, "c")), (a, b, None), "a, b, c の番号")

@test("resolve は、フォルダを何段でもたどる")
def _():
    f = fresh()
    for p in ("/a", "/a/b", "/a/b/c"):
        f.mkdir(p)
    f.write("/a/b/c/note", b"deep")
    eq(f.resolve("/"), 0, "ルート")
    eq(f.read("/a/b/c/note"), b"deep", "/a/b/c/note")
    eq(f.read("a//b/c/note"), b"deep", "a//b/c/note（余分な / があっても同じ）")
    raises(FSError, lambda: f.resolve("/a/x/c"), "途中がないパス")
    raises(FSError, lambda: f.resolve("/a/b/c/note/z"), "ファイルの下をたどるパス")

@test("消すと、ブロックが全部戻ってくる")
def _():
    f = fresh()
    f.write("/keep", b"x")
    before = f.free_count()
    f.write("/big", bytes(9000))
    ok(f.free_count() < before, "書いてもブロックが減っていません")
    f.remove("/big")
    eq(f.free_count(), before, "空きブロックの数")
    eq(f.listdir("/"), ["keep"], "残ったファイル")

@test("ディスクの中身だけから、すべてを復元できる")
def _():
    f = fresh()
    f.mkdir("/etc")
    f.write("/etc/name", b"isseki")
    g = FS(Disk(f.disk.data))
    eq(g.read("/etc/name"), b"isseki", "/etc/name")
@@hint
`n` 番のブロックのビットは、ビットマップの `n >> 3` バイト目の、`n & 7` ビット目です。調べるのは `used[n >> 3] >> (n & 7) & 1`、立てるのは `used[n >> 3] |= 1 << (n & 7)`。
@@hint
`block_of` の間接側: `ino.blocks[NDIRECT]` が0なら、まず番号の表のためのブロックを割り当てます。`table = self.disk.read(ino.blocks[NDIRECT])` で読み、`i` 番目の番号は `table[2*i] | table[2*i+1] << 8`。新しく割り当てたら、表に書いて、ディスクに書き戻します。
@@hint
`resolve` は `no = 0` から始めて、`path.split("/")` の名前ごとに `no = self.lookup(no, name)`。空の名前は飛ばします。フォルダでないものをたどろうとしたら `FSError` です。
@@quiz
同じ中身のファイルに、2つの名前（`/a` と `/b`）をつけることは、この形式でできますか？
- [x] できる。2つの項目が、同じinode番号を指せばよい
- [ ] できない。名前はinodeの中に1つだけ書いてあるから
- [ ] できるが、中身を2つ分書く必要がある
> 名前はフォルダの側にあり、inodeにはないので、いくつの名前からでも同じinodeを指せます。UNIXの「ハードリンク」です。最後の名前が消えたときに中身を解放できるように、本物のinodeは、自分を指す名前の数を数えています。
