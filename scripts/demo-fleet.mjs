#!/usr/bin/env node
/**
 * One rule, many regions: makes a small company in a new Git repository, with a
 * past, and runs the release check on it. Nothing it prints is written here.
 *
 *   node scripts/demo-fleet.mjs [regions] [--keep]
 *
 * It works in a temporary folder and removes it, unless told to keep it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const CLI = resolve(import.meta.dirname, '../cli/contextcourt.mjs');
const n = Math.max(2, Math.min(2000, Number(process.argv.find((x) => /^\d+$/.test(x)) ?? 40)));
const keep = process.argv.includes('--keep');
const dir = mkdtempSync(join(tmpdir(), 'fleet-'));
let day = Date.parse('2026-09-01T09:00:00Z');
const env = () => ({
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'demo',
  GIT_AUTHOR_EMAIL: 'demo@example.invalid',
  GIT_COMMITTER_NAME: 'demo',
  GIT_COMMITTER_EMAIL: 'demo@example.invalid',
  GIT_AUTHOR_DATE: new Date(day).toISOString(),
  GIT_COMMITTER_DATE: new Date(day).toISOString(),
});
const git = (...a) => execFileSync('git', a, { cwd: dir, env: env(), encoding: 'utf8' });
const put = (path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const swap = (path, a, b) => put(path, readFileSync(join(dir, path), 'utf8').replace(a, b));
const later = (days) => (day += days * 86_400_000);
const commit = (text) => (git('add', '-A'), git('commit', '-qm', text));
const branch = (name, text, change) => {
  git('checkout', '-qb', name, 'main');
  change();
  commit(text);
  git('checkout', '-q', 'main');
};
const merge = (name, text) => git('merge', '-q', '--no-ff', '-m', text, name);

const areas = ['eu', 'us', 'ap', 'sa', 'me', 'af'];
const regions = Array.from({ length: n }, (_, i) => `${areas[i % areas.length]}-${1 + Math.floor(i / areas.length)}`);
const pay = (r) => `deploy/${r}/payments.yaml`;
try {
  git('init', '-qb', 'main');
  put('checkout/config.json', '{ "retry": { "window": "30s" } }\n');
  put('messages/queue.yaml', 'max_delay: 10s\n');
  // Not every region is alike: some keep longer than the others.
  for (const [i, r] of regions.entries())
    put(pay(r), `dedup:\n  retention: ${i % 10 === 9 ? 180 : 120}s\n`);
  put(
    'contextcourt.release.json',
    `${JSON.stringify(
      {
        contextcourt: 'release/1',
        each: { region: 'deploy/*/payments.yaml' },
        values: {
          'checkout.window': { read: 'checkout/config.json#retry.window', owner: 'Checkout' },
          'messages.delay': { read: 'messages/queue.yaml#max_delay', owner: 'Messaging' },
          'payments.{region}.retention': {
            read: 'deploy/{region}/payments.yaml#dedup.retention',
            owner: 'Payments',
          },
        },
        rules: [
          {
            id: 'DEDUP',
            rule: 'payments.{region}.retention >= checkout.window + messages.delay + 10s',
            because: 'A payment has to be remembered for as long as it can be tried again.',
            owner: 'Payments',
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  commit('Start');

  // The past: two merges that were each fine, and a night of double charges between them and the fix.
  later(20);
  branch('old-retry', 'Retry a payment for 75 seconds', () => swap('checkout/config.json', '30s', '75s'));
  branch('old-queue', 'Bigger batches', () => swap('messages/queue.yaml', '10s', '40s'));
  later(1);
  merge('old-retry', 'Merge: retry a payment for 75 seconds');
  later(1);
  merge('old-queue', 'Merge: bigger batches');
  later(6);
  swap('checkout/config.json', '75s', '30s');
  swap('messages/queue.yaml', '40s', '10s');
  commit('Put both back after customers were charged twice');

  // Now: three agents, three branches.
  later(30);
  branch('agent-checkout', 'Fewer failed checkouts', () => swap('checkout/config.json', '30s', '70s'));
  branch('agent-messages', 'Batches cost less', () => swap('messages/queue.yaml', '10s', '35s'));
  branch('agent-payments', 'A smaller store', () => {
    for (const r of regions) swap(pay(r), '120s', '100s');
  });

  const run = (...a) => {
    process.stdout.write(`\n$ contextcourt release ${a.join(' ')}\n\n`);
    const from = performance.now();
    const r = spawnSync('node', [CLI, 'release', ...a], { cwd: dir, env: env(), encoding: 'utf8' });
    process.stdout.write(r.stdout + r.stderr);
    process.stdout.write(`(exit ${r.status}, ${Math.round(performance.now() - from)} ms)\n`);
  };
  process.stdout.write(`${n} regions, one rule for all of them, three agents.\n`);
  run('rehearse');
  run('history', '--base', 'main');
  run('compose', '--base', 'main', 'agent-checkout', 'agent-messages', 'agent-payments');
} finally {
  if (keep) process.stdout.write(`\nThe repository is in ${dir}\n`);
  else rmSync(dir, { recursive: true, force: true });
}
