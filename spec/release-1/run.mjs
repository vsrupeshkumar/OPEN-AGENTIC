#!/usr/bin/env node
/**
 * Holds any checker, in any language, to the vectors.
 *
 *   node spec/release-1/run.mjs <command> [arguments]
 *
 * The command gets one release per line on stdin, and writes one answer per line:
 *   {"verdict":"STOP","broken":{"RULE":[["change","change"]]},"order":true}
 * `broken` names, for each broken rule, at least one smallest group of changes that breaks it.
 * `order` says whether the changes can go out one at a time. It is only looked at where that is asked.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);
if (!command) {
  process.stderr.write('Say which command to try: node spec/release-1/run.mjs <command> [arguments]\n');
  process.exit(1);
}
const vectors = JSON.parse(readFileSync(new URL('vectors.json', import.meta.url), 'utf8'));
const r = spawnSync(command, args, {
  input: vectors.map((v) => `${JSON.stringify(v.release)}\n`).join(''),
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'inherit'],
  maxBuffer: 1 << 28,
});
if (r.error) throw r.error;
const answers = r.stdout.split('\n').filter((l) => l.trim());
const key = (g) => JSON.stringify([...g].sort());
let failed = 0;
vectors.forEach((v, i) => {
  const wrong = [];
  let a;
  try {
    a = JSON.parse(answers[i] ?? '');
  } catch {
    wrong.push('gave no answer that is JSON');
  }
  if (a) {
    if (a.verdict !== v.expect.verdict) wrong.push(`said ${a.verdict}, not ${v.expect.verdict}`);
    const rules = Object.keys(v.expect.broken).sort();
    if (String(Object.keys(a.broken ?? {}).sort()) !== String(rules))
      wrong.push(`named broken rules ${Object.keys(a.broken ?? {})}, not ${rules}`);
    else
      for (const rule of rules) {
        const right = new Set(v.expect.broken[rule].map(key));
        if (!a.broken[rule]?.length) wrong.push(`named no group for ${rule}`);
        else if (!a.broken[rule].every((g) => right.has(key(g))))
          wrong.push(`named a group for ${rule} that is not one of the smallest`);
      }
    if (v.expect.order !== undefined && a.order !== v.expect.order)
      wrong.push(`said an order is ${a.order ? '' : 'not '}possible`);
  }
  if (wrong.length) {
    failed++;
    process.stdout.write(`FAIL  ${v.name}: ${wrong.join('; ')}\n`);
  }
});
process.stdout.write(`${vectors.length - failed} of ${vectors.length} vectors agree.\n`);
process.exitCode = failed ? 1 : 0;
