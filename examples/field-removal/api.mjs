// The orders API as a real HTTP server.
import { createServer } from 'node:http';
import { answer } from './orders.mjs';

export const startApi = (serves) =>
  new Promise((ready) => {
    const server = createServer((req, res) => {
      const ok = req.url === '/orders';
      res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(ok ? answer(serves) : { error: 'not found' }));
    });
    server.listen(0, '127.0.0.1', () =>
      ready({
        url: `http://127.0.0.1:${server.address().port}`,
        stop: () => new Promise((done) => server.close(done)),
      }),
    );
  });
