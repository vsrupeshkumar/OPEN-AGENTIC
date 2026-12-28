/**
 * What the release check gets right, and how long it takes.
 *
 *   npx vite-node benchmarks/release/bench.ts            both parts
 *   npx vite-node benchmarks/release/bench.ts accuracy   only the first
 *
 * Accuracy is judged by reference.ts, which was written apart from the engine
 * and shares no code with it. Each size is timed in a process of its own, so
 * that its memory is its own. Raw numbers go to accuracy.json and scale.json.
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { arch, cpus, platform, totalmem } from 'node:os';
import {
  applyRepair,
  checkRelease,
  Live,
  openRelease,
  planOrder,
  repairsOf,
  replay,
  seal,
  type Release,
  type ReleaseFile,
} from '../../src/release';
import { largeRelease } from '../../src/release/large';
import { readValue, type Value } from '../../src/release/value';
import {
  anyOrder,
  bestSingle,
  brokenIn,
  dice,
  everySubset,
  keepsAll,
  makeUp,
  smallestGroups,
  stateOf,
} from './reference';

const here = import.meta.dirname;
const machine = {
  node: process.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
  memoryGB: Math.round(totalmem() / 1e9),
};
const seconds = (n: number): Value => {
  const v = readValue(`${n}s`);
  if (!v) throw new Error('Not a value.');
  return v;
};
const opened = (f: ReleaseFile): Release => {
  const o = openRelease(f);
  if (!o.ok) throw new Error(JSON.stringify(o.problems));
  return o.release;
};
const save = (f: string, x: unknown) => writeFileSync(`${here}/${f}`, `${JSON.stringify(x, null, 2)}\n`);

const table = () => ({ rightStop: 0, falseStop: 0, rightClear: 0, falseClear: 0 });
const note = (t: ReturnType<typeof table>, bad: boolean, said: boolean) =>
  t[bad ? (said ? 'rightStop' : 'falseClear') : said ? 'falseStop' : 'rightClear']++;
const rates = (t: ReturnType<typeof table>) => ({
  ...t,
  precision: t.rightStop / (t.rightStop + t.falseStop) || 0,
  recall: t.rightStop / (t.rightStop + t.falseClear) || 0,
});

/** Not the seeds the engine was built with: 1 to 6000 found a repair it did not offer, which was mended first. */
const FIRST = 100_001;
const SEEDS = 6000;
function accuracy() {
  const engine = table();
  const alone = table();
  const pairs = table();
  /** By how many changes the smallest conflict takes. */
  const bySize: Record<string, { releases: number; engine: number; alone: number; pairs: number }> = {};
  const groups = { rules: 0, same: 0 };
  const repair = {
    releases: 0,
    mended: 0,
    offered: 0,
    offeredHold: 0,
    singleExists: 0,
    singleFound: 0,
    singleLeast: 0,
  };
  const order = { releases: 0, possible: 0, found: 0, foundHolds: 0, saidNoneWrongly: 0, naiveBreaks: 0 };
  const verdicts: Record<string, number> = {};
  /** Clear and stop are right when they hold whatever the missing value is: tried for 0 to 400. */
  const missing = { releases: 0, unchecked: 0, clear: 0, clearWhateverItIs: 0, stop: 0, stopWhateverItIs: 0 };
  const unchecked = { releases: 0, noRuleReadsAChange: 0 };
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
    const p = makeUp(seed);
    const n = p.sets.length;
    const release = opened(p.file);
    const result = checkRelease(release);
    verdicts[result.verdict] = (verdicts[result.verdict] ?? 0) + 1;
    if (result.verdict === 'UNCHECKED') {
      unchecked.releases++;
      if (result.outside.length === new Set(p.sets.flatMap((c) => Object.keys(c.set))).size)
        unchecked.noRuleReadsAChange++;
    }
    const subsets = everySubset(n);
    const truth = brokenIn(p, stateOf(p, subsets.at(-1)!));
    const breaks = (k: number) => subsets.some((g) => g.length <= k && brokenIn(p, stateOf(p, g)).length);
    const said = { engine: result.verdict === 'STOP', alone: breaks(1), pairs: breaks(2) };
    note(engine, truth.length > 0, said.engine);
    // What a check of each change by itself, or of every two, would have said about releasing them all.
    note(alone, truth.length > 0, said.alone);
    note(pairs, truth.length > 0, said.pairs);
    if (truth.length) {
      const least = Math.min(...truth.flatMap((r) => smallestGroups(p, r).map((g) => g.length)));
      const row = (bySize[least] ??= { releases: 0, engine: 0, alone: 0, pairs: 0 });
      row.releases++;
      for (const k of ['engine', 'alone', 'pairs'] as const) if (said[k]) row[k]++;
    }
    for (const rule of truth) {
      groups.rules++;
      const mine = result.broken
        .find((b) => b.rule === rule)
        ?.conflicts.map((c) => [...c.changes].sort().join());
      const theirs = smallestGroups(p, rule).map((g) => [...g].sort().join());
      if (mine && mine.sort().join('|') === theirs.sort().join('|')) groups.same++;
    }
    if (truth.length) {
      repair.releases++;
      const { repairs } = repairsOf(release);
      if (repairs.length) repair.mended++;
      else process.stdout.write(`no repair: seed ${seed}\n`);
      for (const r of repairs) {
        repair.offered++;
        const file = applyRepair(release, r);
        // Held to the reference's own tests, not to the engine's.
        const s = { ...p.start };
        for (const c of file.changes)
          for (const [k, v] of Object.entries(c.set))
            s[k] = typeof v === 'string' ? Number.parseFloat(v) : (v as boolean);
        if (!brokenIn(p, s).length) repair.offeredHold++;
      }
      const best = bestSingle(p);
      if (best.size) {
        repair.singleExists++;
        const one = repairs.filter((r) => r.moves.length === 1 && !r.without.length);
        if (one.length) repair.singleFound++;
        const end = stateOf(p, subsets.at(-1)!);
        const far = (r: (typeof one)[number]) =>
          Math.abs(Number.parseFloat(String(r.moves[0]!.raw)) - (end[r.moves[0]!.key] as number));
        if (one.some((r) => far(r) <= (best.get(r.moves[0]!.key) ?? -1))) repair.singleLeast++;
      }
    } else if (n > 1) {
      order.releases++;
      const can = anyOrder(p);
      const plan = planOrder(release);
      if (
        !keepsAll(
          p,
          p.sets.map((c) => c.id),
        )
      )
        order.naiveBreaks++;
      if (can) {
        order.possible++;
        if (plan.how === 'one at a time') {
          order.found++;
          if (
            keepsAll(
              p,
              plan.steps.flatMap((x) => x.changes),
            )
          )
            order.foundHolds++;
        } else order.saidNoneWrongly++;
      }
    }
    // The same release with one value that a rule reads not known.
    const reads = Object.keys(p.file.values).find(
      (k) =>
        k.endsWith('.n') &&
        p.file.rules.some((r) => r.rule.includes(k)) &&
        !p.file.changes.some((c) => Object.hasOwn(c.set, k)),
    );
    if (reads) {
      const file = structuredClone(p.file);
      delete file.values[reads]!.value;
      const v = checkRelease(opened(file)).verdict;
      missing.releases++;
      if (v === 'UNCHECKED') missing.unchecked++;
      const end = stateOf(p, subsets.at(-1)!);
      const bad = Array.from({ length: 401 }, (_, x) => brokenIn(p, { ...end, [reads]: x }).length > 0);
      if (v === 'CLEAR') {
        missing.clear++;
        if (!bad.includes(true)) missing.clearWhateverItIs++;
      }
      if (v === 'STOP') {
        missing.stop++;
        if (!bad.includes(false)) missing.stopWhateverItIs++;
      }
    }
  }
  const out = {
    what: 'Made-up releases of 2 to 5 changes, judged by reference.ts: whole-number arithmetic, every group and every order tried. rightStop: the whole release breaks a rule and was stopped. "alone" and "pairs" are what checking each change, or every two changes, against the same rules says about the whole.',
    seeds: `${FIRST} to ${FIRST + SEEDS - 1}`,
    machine,
    wholeRelease: { engine: rates(engine), eachChangeAlone: rates(alone), everyTwo: rates(pairs) },
    stoppedByFewestChangesInTheConflict: bySize,
    smallestGroupsSameAsTryingAll: groups,
    repair,
    order,
    verdicts,
    unchecked,
    oneValueNotKnown: missing,
  };
  save('accuracy.json', out);
  return out;
}

const spread = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => Number(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]!.toPrecision(3));
  return { runs: s.length, median: at(0.5), p95: at(0.95), p99: at(0.99), most: at(1) };
};
/** Up to `most` runs, and no longer than about `budget` milliseconds. */
function timed(f: () => unknown, most = 300, budget = 2500) {
  f();
  const xs: number[] = [];
  const end = performance.now() + budget;
  while (xs.length < 5 || (xs.length < most && performance.now() < end)) {
    const t = performance.now();
    f();
    xs.push(performance.now() - t);
  }
  return spread(xs);
}
async function oneSize(size: number) {
  const file = largeRelease(size);
  const release = opened(file);
  const result = checkRelease(release);
  if (result.verdict !== 'STOP' || result.broken[0]?.conflicts[0]?.changes.join() !== 'A,B,C')
    throw new Error('The conflict was not found.');
  const live = new Live(release);
  const started = live.worked;
  const d = dice(size);
  let edits = 0;
  const one = timed(() => {
    edits++;
    live.set(new Map([[`s${d(size)}.window`, seconds(30 + d(40))]]));
  }, 2000);
  // The same edits, every rule worked out again: the outcomes have to agree.
  const again = new Live(release);
  const d2 = dice(size);
  for (let i = 0; i < edits; i++) again.set(new Map([[`s${d2(size)}.window`, seconds(30 + d2(40))]]));
  const same = again.outcomes().every((x, i) => x === live.outcomes()[i]);
  const s = await seal(file);
  if (!s.ok) throw new Error('It was not sealed.');
  const replays: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    const r = await replay(s.sealed);
    replays.push(performance.now() - t);
    if (!r.same) throw new Error('The replay came out differently.');
  }
  return {
    rules: size,
    values: size * 3,
    ms: {
      readFile: timed(() => opened(file)),
      checkAndExplain: timed(() => checkRelease(release)),
      repairs: timed(() => repairsOf(release), 50),
      order: timed(() => planOrder(release), 50),
      everyRuleAgain: timed(() => new Live(release)),
      afterOneValue: one,
      replay: spread(replays),
    },
    rulesWorkedOutAfterOneValue: (live.worked - started) / edits,
    sameAsWorkingAllOut: same,
    peakMemoryMB: Math.round(process.resourceUsage().maxRSS / 1024),
  };
}

const [part, size] = process.argv.slice(2);
if (part === 'size') process.stdout.write(`\n@${JSON.stringify(await oneSize(Number(size)))}`);
else {
  if (part !== 'scale') process.stdout.write(`${JSON.stringify(accuracy(), null, 1)}\n`);
  if (part !== 'accuracy') {
    const rows = [1, 10, 100, 1000, 10_000, 100_000].map((n) => {
      const r = spawnSync('npx', ['vite-node', import.meta.filename, 'size', String(n)], {
        encoding: 'utf8',
      });
      const at = r.stdout.lastIndexOf('\n@');
      if (r.status !== 0 || at < 0) throw new Error(r.stderr);
      const row = JSON.parse(r.stdout.slice(at + 2)) as Awaited<ReturnType<typeof oneSize>>;
      process.stdout.write(`${n}: ${JSON.stringify(row.ms)} ${row.peakMemoryMB} MB\n`);
      return row;
    });
    save('scale.json', {
      what: 'largeRelease(n): n rules over 3n values, three changes that break one rule only together. The size "1" gives the memory that Node and the bundler take by themselves. Milliseconds.',
      machine,
      sizes: rows,
    });
  }
}
