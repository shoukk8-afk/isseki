// マシン室: firmware.py で起動した1台を動かす。自作のPython製CPUでも、このページの高速シミュレータでも動く
(function () {
'use strict';
const C = window.COURSE, { esc } = window.MD;
function room(main) {
  const own = C.LESSONS.filter(l => window.STORE.get(l.id).pass), need = ['uart.s', 'gpu.s', 'trap.s', 'syscall.s', 'sched.s', 'shell.c', 'bus.py', 'firmware.py'];
  let set = window.STORE.lab('m-set') || (own.length ? 'own' : 'std'), eng = window.STORE.lab('m-eng') || 'py', job = null, text = '', bytes = [], frames = 0;
  main.innerHTML = `<div class="rig"><div class="rig-in">
    <div class="head"><div><h1>マシン室</h1><p>${own.length === C.LESSONS.length ? '38個すべて、あなたの部品です。' : own.length ? `あなたの部品${own.length}個と、標準の部品${C.LESSONS.length - own.length}個で組み立てます。` : 'まだ自作の部品がないので、標準の部品で組み立てます。完成すると、こうなります。'}シェルとデモの2つのプログラムが、1つのCPUを分け合って動きます。</p></div>
      <div class="row"><div class="seg" role="group" aria-label="部品"><button data-set="own" ${own.length ? '' : 'disabled'}>自分の部品</button><button data-set="std">標準の部品</button></div>
      <div class="seg" role="group" aria-label="動かし方"><button data-eng="py">Python製CPU</button><button data-eng="js">高速シミュレータ</button></div></div></div>
    <div class="crt"><canvas width="128" height="96" role="img" aria-label="マシンの画面"></canvas><div class="row" style="margin-top:12px"><button class="btn" data-pw>電源を入れる</button><span id="m-st" role="status" style="font-size:14px"></span></div></div>
    <div class="term"><pre tabindex="0" id="m-term" aria-label="端末。ここを選ぶとキーボードで直接打てます"></pre><form><input type="text" id="m-in" aria-label="コマンド" placeholder="コマンドを入力" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"><button class="btn">送る</button></form><div class="keys" role="group" aria-label="よく使うコマンド">${['help', 'calc', 'draw', 'time', 'exit'].map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div></div>
    <div class="stats"><div><b id="m-n">0</b>実行した命令</div><div><b id="m-v">0</b>1秒あたりの命令</div><div><b id="m-t">0</b>割り込みとシステムコール</div><div><b id="m-f">0</b>GPUに出した絵</div></div>
  </div></div>
  <div class="below"><section><h2>何が動いているか</h2><p>電源を入れると、firmware.py がディスクからソースを読み、あなたのコンパイラとアセンブラで機械語に変え、メモリに置いて、CPUを動かし始めます。</p><p>calc は「12+30*2」のような式を計算します。左から1回読むだけの小さな電卓なので、かっこは使えません。</p></section>
    <section><h2>2つの動かし方</h2><p>「Python製CPU」は、cpu.py と trap.py と bus.py が命令を1つずつ実行します。毎秒およそ10万命令です。「高速シミュレータ」は、同じ機械語を、このページに組み込みのRISC-Vシミュレータで実行します。</p></section>
    <section><h2>動かないとき</h2><p>「標準の部品」に切り替えて動くなら、自作の部品のどれかが原因です。${need.map(f => `<a class="mono" href="#${C.byFile[f].id}">${f}</a>`).join('、')} のあたりから確かめてください。</p></section></div>`;
  const $ = s => main.querySelector(s), cv = $('canvas'), term = $('#m-term'), pw = $('[data-pw]'), st = $('#m-st');
  const segs = () => { for (const b of main.querySelectorAll('[data-set]')) b.setAttribute('aria-pressed', b.dataset.set === set); for (const b of main.querySelectorAll('[data-eng]')) b.setAttribute('aria-pressed', b.dataset.eng === eng); }; segs();
  const put = s => { for (const c of s) { if (c === '\b') text = text.slice(0, -1); else text += c; } if (text.length > 20000) text = text.slice(-16000); const end = term.scrollHeight - term.scrollTop - term.clientHeight < 40; term.textContent = text; if (job) { const u = document.createElement('span'); u.className = 'cur'; term.append(u); } if (end) term.scrollTop = term.scrollHeight; };
  const dec = () => { const d = new TextDecoder(); return a => d.decode(new Uint8Array(a), { stream: true }); };
  let n = 0, rate = [], stat = (steps, ms, traps, f) => { n += steps; rate.push([performance.now(), steps]); while (rate.length && performance.now() - rate[0][0] > 1000) rate.shift(); $('#m-n').textContent = n.toLocaleString(); $('#m-v').textContent = rate.reduce((s, r) => s + r[1], 0).toLocaleString(); if (traps !== undefined) $('#m-t').textContent = traps.toLocaleString(); $('#m-f').textContent = f.toLocaleString(); };
  const off = msg => { job?.stop(); job = null; pw.textContent = '電源を入れる'; pw.disabled = false; st.textContent = msg || ''; put(''); };
  async function on() {
    text = ''; n = 0; rate = []; frames = 0; put(''); cv.getContext('2d').clearRect(0, 0, 128, 96); st.textContent = 'ソースから組み立てています'; pw.textContent = '電源を切る'; let dead = false; job = { stop() { dead = true; }, key() { } };
    try {
      const ps = await window.RUN.parts(99, set === 'std'); if (dead) return; const files = window.RUN.codes(ps);
      const boot = eng === 'py' ? 'import sys, machine\nmachine_step, machine_info = machine.machine_step, machine.machine_info' : 'import host, firmware\nc, l = firmware.build(firmware.make_disk())\nhost.emit("".join("%02x" % b for b in c))\nhost.emit(str(l["_start"]))';
      if (eng === 'py') {
        const w = window.RUN.worker({ kind: 'machine', boot, files, slice: 2500, limit: 0 }, {
          out: m => put(m.text), show: m => { frames++; window.DRAW.rgb(cv, m.w, m.h, m.data); }, tick: m => { if (st.textContent) st.textContent = ''; stat(m.steps, m.ms, m.traps, frames); },
          done: e => off(e ? trouble(e) : '電源が切れました'),
        }); job = w;
      } else {
        const got = []; job = window.RUN.worker({ kind: 'run', name: '_build.py', code: boot, files }, { emit: m => got.push(m.text), done: e => { if (dead) return; if (e || got.length < 2) { off(trouble(e || '組み立てに失敗しました')); return; } fast(got); } });
      }
    } catch (e) { off(e.message); }
  }
  function fast([hx, entry]) {
    const b = new Uint8Array(hx.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(hx.substr(i * 2, 2), 16);
    const m = new window.RV.Machine({ bytes: b, base: 0x80000000, entry: Number(entry), lineOf: new Map(), srcOf: new Map(), symbols: {} }, {}), d = dec(); let sent = 0, live = true, last = performance.now(), gc = 0;
    st.textContent = ''; job = { stop() { live = false; }, key: s => m.input.push(...new TextEncoder().encode(s)) };
    const loop = () => { // 毎秒60万命令に合わせる。デモの速さが見やすい値
      if (!live) return; const now = performance.now(), k = Math.min(60000, Math.round((now - last) * 600)); last = now; m.run(k);
      if (m.bytesOut.length > sent) { put(d(m.bytesOut.slice(sent))); sent = m.bytesOut.length; } if (m.fbDirty) { m.fbDirty = false; window.DRAW.fb(cv, m.fb); if (m.gpu.count !== gc) { frames++; gc = m.gpu.count; } }
      stat(k, 0, m.trapCount, frames); if (m.halted) { off(m.error ? 'エラーで止まりました: ' + m.error : '電源が切れました'); return; } setTimeout(loop, 16);
    }; loop();
  }
  const trouble = e => { const m = /File "([^"]+)", line (\d+)/g, at = [...String(e).matchAll(m)].filter(x => !/^_|machine\.py|harness/.test(x[1])).pop(), l = String(e).trim().split('\n').pop(); return `${l}${at ? `（${at[1]} の${at[2]}行目）` : ''}`; };
  const key = s => { if (job) job.key(s); else st.textContent = '先に電源を入れてください'; };
  pw.addEventListener('click', () => job ? off('電源を切りました') : on());
  main.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.set) { set = b.dataset.set; window.STORE.lab('m-set', set); } else if (b.dataset.eng) { eng = b.dataset.eng; window.STORE.lab('m-eng', eng); } else { if (b.dataset.k) key(b.dataset.k + '\n'); return; } segs(); if (job) { off(); on(); } });
  $('form').addEventListener('submit', e => { e.preventDefault(); const i = $('#m-in'); key(i.value + '\n'); i.value = ''; });
  term.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || !job) return; const s = e.key === 'Enter' ? '\n' : e.key === 'Backspace' ? '\x7f' : e.key.length === 1 ? e.key : ''; if (s) { e.preventDefault(); key(s); } });
  put(''); on(); return () => { const j = job; job = null; j?.stop(); };
}
window.ROOM = { room };
})();
