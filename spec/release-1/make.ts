/**
 * Writes vectors.json: the cases answered by hand, and 60 made up from seeds and
 * answered by the plain reference in benchmarks/release/reference.ts. The engine
 * takes no part in the answers. Run: npx vite-node spec/release-1/make.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { anyOrder, brokenIn, makeUp, smallestGroups, stateOf } from '../../benchmarks/release/reference';

const here = import.meta.dirname;
const byHand = JSON.parse(readFileSync(`${here}/cases.json`, 'utf8')) as object[];
const seeded = Array.from({ length: 60 }, (_, i) => {
  const p = makeUp(9000 + i);
  const all = p.sets.map((_s, j) => j);
  const broken = brokenIn(p, stateOf(p, all));
  const spoken = new Set(p.file.rules.map((r) => r.rule).join(' ').match(/[sf]\d\.\w+/g) ?? []);
  const sums = p.file.rules.some((r) => r.rule.startsWith('sum(s*'));
  const heard = p.sets.some((s) => Object.keys(s.set).some((k) => spoken.has(k) || (sums && k.startsWith('s'))));
  return {
    name: `made up from seed ${9000 + i}`,
    release: p.file,
    expect: {
      verdict: broken.length ? 'STOP' : heard ? 'CLEAR' : 'UNCHECKED',
      // Every smallest group of changes that breaks the rule. An answer has to name at least one of them.
      broken: Object.fromEntries(broken.map((r) => [r, smallestGroups(p, r)])),
      ...(broken.length ? {} : { order: anyOrder(p) }),
    },
  };
});
writeFileSync(`${here}/vectors.json`, `${JSON.stringify([...byHand, ...seeded], null, 1)}\n`);
