import { createPy } from './core.mjs';
const url = new URL('./micropython.wasm', import.meta.url).href;
let machine = null, keys = [];
onmessage = async ({ data: m }) => {
  if (m.kind === 'key') { keys.push(...new TextEncoder().encode(m.text)); return; }
  if (m.kind === 'stop') { machine = null; return; }
  let buf = '', timer = 0; const flush = () => { clearTimeout(timer); timer = 0; if (buf) { postMessage({ kind: 'out', text: buf }); buf = ''; } };
  try {
    const py = await createPy({
      url, support: m.support,
      onOut: s => { buf += s; if (buf.length > 4000) flush(); },
      onResult: (name, ok, msg) => { flush(); postMessage({ kind: 'result', name, ok, msg }); },
      onShow: (w, h, data) => { flush(); postMessage({ kind: 'show', w, h, data }, [data.buffer]); },
      onEmit: text => postMessage({ kind: 'emit', text }),
    });
    postMessage({ kind: 'ready' });
    py.write(m.files || {});
    let error = null;
    if (m.kind === 'run') error = py.run(m.name, m.code);
    else if (m.kind === 'test') error = py.test(m.name, m.code, m.tests);
    else if (m.kind === 'machine') {
      error = py.exec(m.boot); flush();
      if (!error) {
        const me = machine = {};
        const g = py.mp.globals, step = g.get('machine_step'), info = g.get('machine_info');
        const loop = () => {
          if (machine !== me) return;
          try {
            const k = keys.splice(0); const t = performance.now();
            const n = step(k.join(' '), m.slice || 3000); flush();
            postMessage({ kind: 'tick', steps: n, ms: performance.now() - t, traps: Number(String(info()).split(' ')[1]) });
            if (n > 0) setTimeout(loop, 0); else postMessage({ kind: 'done', error: null });
          } catch (e) { flush(); postMessage({ kind: 'done', error: String(e.message ?? e) }); }
        };
        loop(); return;
      }
    }
    flush(); postMessage({ kind: 'done', error });
  } catch (e) { flush(); postMessage({ kind: 'done', error: 'Python を起動できませんでした: ' + (e?.message ?? e) }); }
};
