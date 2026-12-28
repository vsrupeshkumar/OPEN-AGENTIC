/**
 * How long a person waits for the release page to ask three sites on three
 * origins and give its verdict, and how long one question to a site takes.
 *
 *   npm run build && npx vite preview --port 4173 --root src/frontend & node scripts/serve-teams.mjs &
 *   node benchmarks/release/browser.mjs [app address]
 *
 * Everything runs on this machine, so the network itself takes no time here.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';

const { chromium } = createRequire(import.meta.url)('playwright');
const app = process.argv[2] ?? 'http://localhost:4173/';
const TEAMS = {
  checkout: 'http://localhost:4181/',
  messages: 'http://localhost:4182/',
  payments: 'http://localhost:4183/',
};
const spread = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q) => Math.round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]);
  return { runs: s.length, median: at(0.5), p95: at(0.95), most: at(1) };
};
const browser = await chromium.launch();
const cold = [];
const calls = [];
for (let i = 0; i < 20; i++) {
  // A new context has nothing cached, as on a first visit.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('**/release-sites.json', (r) => r.fulfill({ json: TEAMS }));
  await page.goto(`${app}#/app/release`, { waitUntil: 'commit' });
  const start = performance.now();
  await page.locator('.rel-verdict').filter({ hasText: 'DEDUP-1' }).waitFor();
  await page.getByText('Payment Engineering’s site says no').waitFor();
  cold.push(performance.now() - start);
  await page.getByRole('button', { name: 'Engineering' }).click();
  await page.getByRole('tab', { name: 'What crossed' }).click();
  for (const t of await page.locator('.rel-crossings summary').allTextContents()) {
    const ms = / back, (\d+) ms/.exec(t);
    if (ms) calls.push(Number(ms[1]));
  }
  await context.close();
}
const out = {
  what: 'pageToVerdict: from the first byte of the page to the verdict, the repairs and the three owners’ answers, with nothing cached. oneCall: one question to one site and its answer, over postMessage between two origins. Milliseconds.',
  machine: { node: process.version, browser: browser.version(), cpu: cpus()[0]?.model, cores: cpus().length },
  pageToVerdict: spread(cold),
  oneCall: spread(calls),
};
writeFileSync(`${import.meta.dirname}/browser.json`, `${JSON.stringify(out, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
await browser.close();
