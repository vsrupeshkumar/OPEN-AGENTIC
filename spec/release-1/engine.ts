/** ContextCourt's own engine, answering the way run.mjs asks. */
import { createInterface } from 'node:readline';
import { checkRelease, openRelease, planOrder } from '../../src/release';

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const o = openRelease(JSON.parse(line));
  if (!o.ok) {
    process.stdout.write(`${JSON.stringify({ problems: o.problems })}\n`);
    continue;
  }
  const r = checkRelease(o.release);
  const broken = Object.fromEntries(r.broken.map((b) => [b.rule, b.conflicts.map((c) => c.changes)]));
  const order = r.verdict === 'STOP' ? undefined : planOrder(o.release).how === 'one at a time';
  process.stdout.write(`${JSON.stringify({ verdict: r.verdict, broken, order })}\n`);
}
