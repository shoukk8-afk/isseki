// MicroPython を 1 つ立ち上げ、学習者のファイルを置いて実行する。ブラウザのワーカーと tools/check.mjs の両方から使う。
import { loadMicroPython } from './micropython.mjs';

export async function createPy({ url, support, onOut, onResult, onShow, onEmit }) {
  const dec = new TextDecoder();
  const mp = await loadMicroPython({ url, heapsize: 48 * 1024 * 1024, linebuffer: false, stdout: b => onOut?.(dec.decode(b, { stream: true })) });
  mp.registerJsModule('host', {
    result: (n, ok, m) => onResult?.(String(n), !!ok, String(m ?? '')),
    show: (w, h, p, n) => onShow?.(w, h, mp._module.HEAPU8.slice(p, p + n)),
    emit: s => onEmit?.(String(s)),
  });
  mp.runPython("import sys\nsys.path.insert(0, '/')");
  for (const [n, s] of Object.entries(support)) mp.FS.writeFile('/' + n, s);
  const clean = e => String(e.message ?? e).split('\n').filter(l => l.trim() && !/<stdin>|^Traceback/.test(l)).join('\n').replace(/File "\/+/g, 'File "');
  return {
    mp,
    write(files) { for (const [n, s] of Object.entries(files)) mp.FS.writeFile('/' + n, s); },
    // 学習者のコードをそのまま実行する（__name__ は "__main__"）
    run(name, code) {
      mp.FS.writeFile('/' + name, code);
      try { mp.runPython(`exec(compile(open('/${name}').read(), '${name}', 'exec'), {'__name__': '__main__'})`); return null; } catch (e) { return clean(e); }
    },
    // 学習者のファイルをモジュールとして置き、テストを走らせる
    test(name, code, tests) {
      mp.FS.writeFile('/' + name, code); mp.FS.writeFile('/_test.py', 'from harness import *\n' + tests);
      try { mp.runPython(`import ${name.replace(/\.py$/, '')}`); mp.runPython('import _test'); return null; } catch (e) { return clean(e); }
    },
    exec(code) { try { mp.runPython(code); return null; } catch (e) { return clean(e); } },
  };
}
