/**
 * How well sentences of policy are read, by this compiler and by the reader the
 * court already had. Run: npx vite-node benchmarks/release/policy-measure.ts
 *
 * policy-heldout.json was written by someone who had not seen the compiler, and
 * the compiler was written by someone who had not seen it. The first run on it
 * is kept in policy-first-run.json and is never written over.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { normalizeEvidence } from '../../src/core/normalizer';
import { parseCondition } from '../../src/core/conditions';
import type { EvidenceRecord } from '../../src/core/types';
import { readPolicy } from '../../src/release/policy';
import { devItems, flat, wrongFields, type Expected, type Item } from './policy-score';

const here = import.meta.dirname;
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');

/** What both readers can say: what is asked for, and the amount. */
interface Gist {
  kind: string;
  limit: string;
}
const gist = (e: Expected): Gist => ({
  kind: e.demand.kind,
  limit: e.limit ? `${e.limit.op} ${e.limit.amount}` : '',
});
function before(text: string): Gist | null {
  const [p] = normalizeEvidence({
    id: 'e',
    extractedText: text,
    sourceSystem: 'manual',
    sourceObjectId: 'e',
  } as unknown as EvidenceRecord);
  if (!p || p.hedged) return null;
  const c = parseCondition(p.condition);
  const kind =
    p.predicate === 'requiresAdditionalApproval'
      ? p.object === 'false'
        ? 'none'
        : 'approval'
      : p.predicate.startsWith('value:')
        ? 'bound'
        : p.predicate === 'forbidden' && p.object === 'false'
          ? 'none'
          : p.predicate;
  return { kind, limit: c ? `${c.op} ${c.value}` : '' };
}
const same = (a: Gist, b: Gist) => a.kind === b.kind && a.limit === b.limit;

function score(items: Item[]) {
  const count = () => ({ sentences: 0, right: 0, asked: 0, wrong: 0 });
  type Row = ReturnType<typeof count>;
  const sets: Record<'whole' | 'gist' | 'before', Record<string, Row>> = { whole: {}, gist: {}, before: {} };
  const missed: Record<string, number> = {};
  const add = (set: keyof typeof sets, i: Item, outcome: 'right' | 'asked' | 'wrong') => {
    for (const k of ['all', i.expect ? 'is a rule' : 'has to be asked about', i.kind]) {
      const row = (sets[set][k] ??= count());
      row.sentences++;
      row[outcome]++;
    }
  };
  for (const i of items) {
    const r = readPolicy(i.text);
    const got = r.ok ? flat(r.policy) : null;
    const old = before(i.text);
    if (!i.expect) {
      add('whole', i, got ? 'wrong' : 'right');
      add('gist', i, got ? 'wrong' : 'right');
      add('before', i, old ? 'wrong' : 'right');
      continue;
    }
    const wrong = got ? wrongFields(got, i.expect) : [];
    for (const f of wrong) missed[f] = (missed[f] ?? 0) + 1;
    add('whole', i, !got ? 'asked' : wrong.length ? 'wrong' : 'right');
    add('gist', i, !got ? 'asked' : same(gist(got), gist(i.expect)) ? 'right' : 'wrong');
    add('before', i, !old ? 'asked' : same(old, gist(i.expect)) ? 'right' : 'wrong');
  }
  return { ...sets, partsRead: missed };
}

const held = JSON.parse(readFileSync(`${here}/policy-heldout.json`, 'utf8')) as Item[];
const out = {
  what: 'whole: every part of the rule as a careful reader wrote it down. gist: what is asked for and the amount. before: the same gist, by the reader the court had. For a sentence that has to be asked about, right means it asked.',
  compiler: sha(`${here}/../../src/release/policy.ts`),
  heldOut: { sha256: sha(`${here}/policy-heldout.json`), ...score(held) },
  development: score(devItems()),
};
const first = `${here}/policy-first-run.json`;
if (!existsSync(first)) writeFileSync(first, `${JSON.stringify(out, null, 2)}\n`);
writeFileSync(`${here}/policy-results.json`, `${JSON.stringify(out, null, 2)}\n`);
for (const [set, rows] of [
  ['held out, every part', out.heldOut.whole],
  ['held out, gist', out.heldOut.gist],
  ['held out, gist, the old reader', out.heldOut.before],
] as const) {
  process.stdout.write(`${set}\n`);
  for (const [k, r] of Object.entries(rows))
    process.stdout.write(
      `  ${k.padEnd(24)} ${r.right} right, ${r.asked} asked, ${r.wrong} wrong, of ${r.sentences}\n`,
    );
}
process.stdout.write(`parts read otherwise: ${JSON.stringify(out.heldOut.partsRead)}\n`);
