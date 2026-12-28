// Start the API as a release leaves it, and run both readers against it over HTTP.
//   node examples/field-removal/try.mjs
import { readFileSync } from 'node:fs';
import { startApi } from './api.mjs';
import { runReaders } from './readers.mjs';

export async function tryRelease(v) {
  const api = await startApi({
    customer_name: v['api.serves_customer_name'],
    customer: v['api.serves_customer'],
  });
  try {
    const orders = await (await fetch(`${api.url}/orders`)).json();
    return runReaders(orders, { frontend: v['frontend.reads'], worker: v['worker.reads'] });
  } finally {
    await api.stop();
  }
}

if (process.argv[1] === import.meta.filename) {
  const file = JSON.parse(readFileSync(new URL('release.json', import.meta.url), 'utf8'));
  const now = Object.fromEntries(Object.entries(file.values).map(([k, v]) => [k, v.value]));
  const after = Object.assign({}, now, ...file.changes.map((c) => c.set));
  console.log('Before the release:', await tryRelease(now));
  console.log('After it:', await tryRelease(after));
}
