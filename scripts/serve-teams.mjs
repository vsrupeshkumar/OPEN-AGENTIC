/**
 * Serves the three example team sites, each on an address of its own, so that a
 * browser treats them as three different websites:
 *
 *   npm run build && node scripts/serve-teams.mjs [first port]     default: 4181, 4182, 4183
 *
 * Read-only, and only for this computer.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '../src/frontend/dist/teams');
const first = Number(process.argv[2] ?? 4181);
const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
};

['checkout', 'messages', 'payments'].forEach((team, i) => {
  const dir = join(root, team);
  createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      const file = normalize(join(dir, path.endsWith('/') ? `${path}index.html` : path));
      if (!file.startsWith(dir + sep) || !['GET', 'HEAD'].includes(req.method ?? '')) throw new Error();
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[file.split('.').pop() ?? ''] ?? 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        // A site's manifest and network are there for other sites to read.
        'access-control-allow-origin': '*',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    }
  }).listen(first + i, 'localhost', () => console.log(`${team}: http://localhost:${first + i}/`));
});
