// 手元で見るための小さなサーバー: node tools/serve.mjs [ポート]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const dir = path.resolve(import.meta.dirname, '..'), T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json', '.py': 'text/plain; charset=utf-8' };
const port = Number(process.argv[2] || 8000);
http.createServer((q, r) => { const f = path.join(dir, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html')); if (!f.startsWith(dir + path.sep) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
