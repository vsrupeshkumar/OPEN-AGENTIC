/**
 * One definition for many instances: is it the same as writing each out by hand,
 * are the clashes a rehearsal shows real, and how long do hundreds of regions take?
 *
 *   npx vite-node benchmarks/release/fleet.ts            everything, about a minute
 *   npx vite-node benchmarks/release/fleet.ts accuracy   only the first part
 *
 * The answers it is held to are worked out here in plain numbers, with no code
 * from the engine. Raw numbers go to fleet.json.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import {
  checkRelease,
  instantiate,
  mendEverywhere,
  openRelease,
  rehearse,
  type Release,
  type ReleaseFile,
} from '../../src/release';
import { dice } from './reference';

const OUT = join(import.meta.dirname, 'fleet.json');
const RUNS = 3000;
const FIRST = 200_001;

function accuracy() {
  const out = {
    seeds: [FIRST, FIRST + RUNS - 1],
    bad: { all: 0, stopped: 0 },
    good: { all: 0, stopped: 0 },
    instancesBroken: { all: 0, named: 0 },
    everywhere: { offered: 0, mends: 0, oneLessFails: 0 },
    rehearsal: { shown: 0, realClash: 0, eachAloneFine: 0 },
  };
  const open = (f: ReleaseFile): Release => {
    const o = openRelease(f);
    if (!o.ok) throw new Error(JSON.stringify(o.problems));
    return o.release;
  };
  for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
    const d = dice(seed);
    const names = Array.from({ length: 2 + d(8) }, (_, i) => `r${i}`);
    const [a, b, spare] = [10 + d(50), 10 + d(50), d(20)];
    const keep = a + b + spare + d(60);
    // Some have an exception written out by hand.
    const own: Record<string, number> = {};
    for (const n of names) if (d(5) === 0) own[n] = a + b + spare + d(90);
    const at = (n: string) => own[n] ?? keep;
    const [na, nb, nk] = [a + d(40), b + d(40), Math.max(1, keep - d(30))];
    const template = {
      contextcourt: 'release/1' as const,
      values: {
        'a.n': { value: `${a}s`, owner: 'A' },
        'b.n': { value: `${b}s`, owner: 'B' },
        'k.{r}.n': { value: `${keep}s`, owner: 'K' },
        ...Object.fromEntries(
          Object.entries(own).map(([n, v]) => [`k.${n}.n`, { value: `${v}s`, owner: 'K' }]),
        ),
      },
      rules: [{ id: 'R', rule: `k.{r}.n >= a.n + b.n + ${spare}s` }],
      changes: [
        { id: 'a', set: { 'a.n': `${na}s` } },
        { id: 'b', set: { 'b.n': `${nb}s` } },
        {
          id: 'k',
          set: {
            'k.{r}.n': `${nk}s`,
            ...Object.fromEntries(Object.entries(own).map(([n, v]) => [`k.${n}.n`, `${v}s`])),
          },
        },
      ] as ReleaseFile['changes'],
    };
    const w = instantiate(template, { r: names });
    if (!w.ok) throw new Error(JSON.stringify(w.problems));
    const file = w.written.file as ReleaseFile;
    const release = open(file);
    // The plain answer.
    const after = (n: string) => own[n] ?? nk;
    const fails = names.filter((n) => after(n) < na + nb + spare);
    const got = checkRelease(release);
    const side = fails.length ? out.bad : out.good;
    side.all++;
    if (got.verdict === 'STOP') side.stopped++;
    out.instancesBroken.all += fails.length;
    out.instancesBroken.named += fails.filter((n) => got.broken.some((x) => x.rule === `R/${n}`)).length;
    if (names.some((n) => at(n) < a + b + spare)) throw new Error('It has to hold at the start.');

    for (const m of mendEverywhere(release, w.written.values)) {
      out.everywhere.offered++;
      const to = Number(m.to.replace('s', ''));
      const ok = (x: number) => names.every((n) => (m.in.includes(n) ? x : after(n)) >= na + nb + spare);
      if (ok(to)) out.everywhere.mends++;
      if (!ok(to - 1)) out.everywhere.oneLessFails++;
    }
    if (seed % 10 === 0)
      for (const t of rehearse(open({ ...file, changes: [] }), { releases: 200, seed }).traps) {
        if (!t.example) continue;
        out.rehearsal.shown++;
        const n = t.rule.slice(2);
        const num = (s: string) => Number(s.replace(/m?s$/, '')) / (s.endsWith('ms') ? 1000 : 1);
        const holds = (ms: typeof t.example.moves) => {
          const v = (k: string, was: number) => {
            const m = ms.find((x) => x.key === k);
            return m ? num(m.to) : was;
          };
          return v(`k.${n}.n`, at(n)) >= v('a.n', a) + v('b.n', b) + spare;
        };
        if (!holds(t.example.moves)) out.rehearsal.realClash++;
        if (t.example.moves.every((m) => holds([m]))) out.rehearsal.eachAloneFine++;
      }
  }
  return out;
}

/** The whole command, from starting Node to the answer, on a real repository with one file for each region. */
function scale() {
  const root = resolve(import.meta.dirname, '../..');
  const median = (xs: number[]) => xs.sort((x, y) => x - y)[Math.floor(xs.length / 2)]!;
  return [10, 100, 500, 1000, 2000].map((regions) => {
    const said = execFileSync('node', [join(root, 'scripts/demo-fleet.mjs'), String(regions), '--keep'], {
      encoding: 'utf8',
    });
    const dir = /^The repository is in (.+)$/m.exec(said)![1]!;
    const time = (...a: string[]) => {
      const took: number[] = [];
      for (let i = 0; i < 3; i++) {
        const from = performance.now();
        const r = spawnSync('node', [join(root, 'cli/contextcourt.mjs'), 'release', ...a], { cwd: dir });
        took.push(performance.now() - from);
        if (r.status !== (a[0] === 'compose' ? 2 : 0)) throw new Error(`${a[0]} exited ${r.status}`);
      }
      return Math.round(median(took));
    };
    const row = {
      regions,
      composeMs: time('compose', '--base', 'main', 'agent-checkout', 'agent-messages', 'agent-payments'),
      rehearseMs: time('rehearse'),
      historyMs: time('history', '--base', 'main'),
    };
    rmSync(dir, { recursive: true, force: true });
    return row;
  });
}

const old = (() => {
  try {
    return JSON.parse(readFileSync(OUT, 'utf8')) as object;
  } catch {
    return {};
  }
})();
const result = {
  ...old,
  accuracy: accuracy(),
  ...(process.argv.includes('accuracy')
    ? {}
    : { machine: `${cpus().length} x ${cpus()[0]?.model}, Node ${process.version}`, scale: scale() }),
};
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 1)}\n`);
