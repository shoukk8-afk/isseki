# 一石から

トランジスタ1個から、CPU・GPU・コンパイラ・OSを自分で書き、最後に1台のコンピュータとして起動する、ブラウザだけで動く学習サイトです。サーバー側の処理はなく、静的なファイルだけでできています。

公開ページ: https://isseki-chi.vercel.app/

## 手元で開く

```bash
node tools/serve.mjs 8000
```

`http://127.0.0.1:8000/` を開きます。`file://` で直接開くと、Pythonを動かすWorkerが読み込めません。

## 構成

| 場所 | 中身 |
|---|---|
| `content/*.md` | レッスン38本。本文、出発点のコード、模範解答、テスト、クイズが1つのファイルに入っている |
| `js/rv32.js` | RV32IM + Zicsr のアセンブラとシミュレータ |
| `js/vlog.js` | Verilogのサブセットのシミュレータ |
| `js/course.js` | 部とレッスンの一覧。順番はここで決まる |
| `js/lesson.js` | `content/*.md` の読み取りと、アセンブリ・Verilogの採点 |
| `js/run.js` | Python Workerの起動、部品の受け渡し、Cのコンパイル |
| `js/bench.js`、`js/editor.js` | 作業台（エディタ、実行、テスト、レジスタ、波形、画面） |
| `js/widgets-*.js` | 本文中の動く図。`{{w:名前}}` で呼び出す |
| `js/board.js`、`js/machine.js`、`js/app.js` | ホーム、マシン室、ページの切り替え |
| `js/store.js` | 記録の保存（localStorageと、使えるときは本人専用のデータベース） |
| `py/` | MicroPython（WASM）、採点の土台、最後に起動するマシン。`*.py.txt` はPythonのソース（`.py` を配信しない置き場所があるので、この名前にしてある） |

## レッスンの書式

行頭の `@@名前` で区切ります。

| 区切り | 中身 |
|---|---|
| `@@goal` | ひとことの目標 |
| `@@body` | 本文。`{{w:名前}}` で図が入る |
| `@@deep 題` | 折りたたみの詳しい話。いくつでも |
| `@@task` | 課題 |
| `@@use` | このコードが使う、前のレッスンのファイル |
| `@@code` | コード。`<<<` から `===` までが出発点、`===` から `>>>` までが模範解答、外側は共通 |
| `@@tests` | テスト。`== 名前` で1件ずつ |
| `@@driver` | アセンブリとCを実行するときの、呼び出し側のコード |
| `@@lib` | 実行とテストの両方に付け足すコード |
| `@@demo` | Verilogを実行するときの、入力の変化 |
| `@@hint` | ヒント。いくつでも |
| `@@quiz` | 確認問題 |

## 検査

```bash
node tools/check.mjs
```

全レッスンについて、模範解答が全テストに合格することと、出発点のコードが合格しないことを確かめます。`node tools/check.mjs cpu -v` で1本だけ、詳しく見られます。

カーネルかアプリの模範解答を変えたら、ホームの画面で動く機械語も作り直します。

```bash
node tools/build-os.mjs
```

## ほかの道具との関係

- 命令とメモリの番地は、QEMUの `virt` に合わせてあります。`boot`、`trapsw`、`syscall`、`sched` の模範解答は `qemu-system-riscv32 -M virt -bios none` で動きます。GPU（0x30000000）と画面（0x20000000）は、このコース独自のものです
- Verilogの3本は、Yosysの `synth_ice40` を通ります

## 使っているもの

MicroPython（MITライセンス。`py/micropython-LICENSE.txt`）を、WebAssembly版のまま同梱しています。

## Vercelで配信する

`main` にpushすると、自動で本番に反映されます。ビルドは要りません。リポジトリをそのまま静的ファイルとして配信します（`vercel.json`）。`tools/` と `README.md` は `.vercelignore` で外してあります。

Vercelで開いたときの学習記録は、見ている人のブラウザ（localStorage）だけに残ります。
