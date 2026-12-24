// 開發與測試用的靜態檔案伺服器。
// 用法：node tools/serve.mjs [--lan]。--lan 讓同一個區域網路的手機也能連線
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

export async function serve({ root, port = 0, host = '127.0.0.1' }) {
  const base = resolve(root) + sep;
  const server = http.createServer(async (req, res) => {
    const reject = (status) => res.writeHead(status, { 'Content-Type': 'text/plain' }).end(String(status));
    let name;
    try {
      name = decodeURIComponent(req.url.split('?', 1)[0]);
    } catch {
      return reject(400);
    }
    if (name.includes('\0')) return reject(400);
    const file = resolve(base, '.' + (name.endsWith('/') ? `${name}index.html` : name));
    if (!file.startsWith(base)) return reject(404);
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': 'no-cache',
      });
      res.end(body);
    } catch {
      reject(404);
    }
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, done);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((done) => {
        server.close(done);
        server.closeAllConnections();
      }),
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const lan = process.argv.includes('--lan');
  const root = fileURLToPath(new URL('../dist/', import.meta.url));
  const port = Number(process.env.PORT || 8080);
  const { origin } = await serve({ root, port, host: lan ? '0.0.0.0' : '127.0.0.1' });
  console.log(`在這台電腦開啟 ${origin}`);
  if (lan)
    for (const { address, family, internal } of Object.values(networkInterfaces()).flat())
      if (family === 'IPv4' && !internal) console.log(`在手機開啟 http://${address}:${port}`);
}
