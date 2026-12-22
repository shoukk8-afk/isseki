// ホームの画面で動かす完成品（模範解答をコンパイルした機械語）を py/os.json に書き出す
// 使い方: node tools/build-os.mjs
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { createPy } from '../py/core.mjs';
const require = createRequire(import.meta.url), dir = path.resolve(import.meta.dirname, '..'), C = require('../js/course.js'), LS = require('../js/lesson.js');
const read = f => fs.readFileSync(dir + '/' + f, 'utf8'), out = [];
const py = await createPy({ support: { 'harness.py': read('py/harness.py.txt'), 'screen.py': read('py/screen.py.txt') }, onEmit: s => out.push(s) });
py.write(Object.fromEntries(C.LESSONS.map(l => [l.file, LS.parseLesson(read(`content/${l.id}.md`)).solution])));
const e = py.exec('import host, firmware\nc, l = firmware.build(firmware.make_disk())\nhost.emit("".join("%02x" % b for b in c).rstrip("0"))\nhost.emit(str(l["_start"]))'); if (e) throw new Error(e);
const code = Buffer.from(out[0] + (out[0].length % 2 ? '0' : ''), 'hex'); fs.writeFileSync(dir + '/py/os.json', JSON.stringify({ entry: Number(out[1]), code: code.toString('base64') }) + '\n'); console.log(code.length, 'バイト');
