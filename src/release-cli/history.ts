/**
 * Today's rules over what was already merged: which merges broke one, for how
 * long, and in which of them both sides were fine until they met.
 *
 * It reads commits out of git and changes nothing. It names commits and never
 * people.
 */
import { openRelease, tryAtom, type Problem, type Raw } from '../release/model';
import { workedOut } from '../release/check';
import { instantiate, type From } from '../release/instances';
import { readValue, type Value } from '../release/value';
import type { Get } from '../release/expr';
import {
  alike,
  blobs,
  commit,
  eachAt,
  findFile,
  git,
  globsOf,
  namesIn,
  parseRelease,
  placeProblems,
  type RepoFile,
} from './repo';
import { splitRead, valueIn, type Where } from './read';

export interface Landed {
  commit: string;
  on: string;
  subject: string;
}
export interface Past {
  rule: string;
  /** For which instances of the rule, when it is written for many. */
  in?: string[];
  by: Landed;
  /** Both sides held the rule, and the merge of them did not. Null for a single commit: Git does not say what its branch was. */
  clash: boolean | null;
  /** What else moved a value of the rule since the branch began. */
  with: Landed[];
  worked: string;
  /** The first commit after which it held again, or nothing when it still does not. */
  mended?: Landed & { days: number };
}
export interface History {
  base: string;
  /** Commits on the base branch that touched a file the values are read from. */
  looked: number;
  merges: number;
  from?: string;
  /** Those that moved a value some rule reads. */
  moved: number;
  found: Past[];
  /** Rules, how often one of their values was moved, and at how many of the commits they could not be worked out. */
  rules: Array<{ rule: string; moved: number; broken: number; notKnown: number }>;
  notes: string[];
}

/** What landed on the base between the start of a branch and its merge. */
async function metSince(root: string, first: string, second: string): Promise<Set<string>> {
  const began = (await git(root, 'merge-base', first, second).catch(() => '')).trim();
  if (!began) return new Set();
  return new Set(
    (await git(root, 'rev-list', '--first-parent', `${began}..${first}`)).split('\n').filter(Boolean),
  );
}

export async function lookBack(o: {
  dir: string;
  base: string;
  file?: string;
  last?: number;
}): Promise<{ ok: true; history: History } | { ok: false; problems: Problem[] }> {
  const root = (await git(o.dir, 'rev-parse', '--show-toplevel')).trim();
  const head = await commit(root, o.base);
  const last = Math.max(1, Math.min(5000, Math.floor(o.last ?? 500)));
  const notes: string[] = [];
  // The rules are today's: the ones being written here, or those on the base.
  const found = await findFile(root, o.file, [null, head]);
  const written = parseRelease(found.path, found.text) as RepoFile | null;
  if (typeof written?.values !== 'object' || written.values === null || !Array.isArray(written.rules))
    throw new Error(`${found.path} is not a release file.`);
  const globs = globsOf(written.each);
  const each = await eachAt(root, globs, head);
  const w = instantiate(written as unknown as Parameters<typeof instantiate>[0], each);
  if (!w.ok) return w;
  const spec = w.written.file as unknown as RepoFile;
  const wrong = placeProblems(spec);
  if (wrong.length) return { ok: false, problems: wrong };
  const from: ReadonlyMap<string, From> = w.written.rules;
  const o2 = openRelease({
    ...spec,
    changes: [],
    values: Object.fromEntries(
      Object.entries(spec.values).map(([k, { read: _, match: _m, as: _a, value: _v, ...rest }]) => [k, rest]),
    ),
  });
  if (!o2.ok) return o2;
  const release = o2.release;
  for (const u of release.unread) notes.push(`${u.rule} was left out: ${u.why}`);
  if ((await git(root, 'rev-parse', '--is-shallow-repository')).trim() === 'true')
    notes.push('This clone holds only the newest commits, so older ones were not looked at.');

  const paths = [
    ...new Set([
      found.path,
      ...Object.values(spec.values).flatMap((v) => (v.read ? [splitRead(v.read).path] : [])),
    ]),
  ];
  const log = await git(
    root,
    'log',
    '--first-parent',
    `--max-count=${last}`,
    '--format=%H%x1f%P%x1f%cs%x1f%cI%x1f%s%x1e',
    head,
    ...(paths.length <= 500 ? ['--', ...paths.map((p) => `:(literal)${p}`)] : []),
  );
  const line = log
    .split('\x1e')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [sha, parents, on, at, subject] = x.split('\x1f') as [string, string, string, string, string];
      return {
        sha,
        parents: parents.split(' ').filter(Boolean),
        at: Date.parse(at),
        told: { commit: sha.slice(0, 10), on, subject: subject.slice(0, 200) } satisfies Landed,
      };
    })
    .reverse();

  // A file seen before under the same content is not read again.
  const texts = new Map<string, string | null>();
  const known = new Map<string, Raw | null>();
  const read = async (sha: string): Promise<Map<string, Raw>> => {
    const tree = new Map<string, string>();
    for (const x of (await git(root, 'ls-tree', '-r', '-z', sha)).split('\0')) {
      const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(x);
      if (m) tree.set(m[2]!, m[1]!);
    }
    const ids = [...new Set(paths.flatMap((p) => tree.get(p) ?? []))].filter((id) => !texts.has(id));
    (await blobs(root, ids)).forEach((x, i) => texts.set(ids[i]!, x));
    const text = (path: string): { id: string; text: string } | null => {
      const id = tree.get(path);
      const x = id === undefined ? null : texts.get(id);
      return id === undefined || x === null || x === undefined ? null : { id, text: x };
    };
    const there = namesIn(globs, [...tree.keys()]);
    const own = text(found.path);
    let theirs: RepoFile['values'] = {};
    if (own && Object.values(spec.values).some((v) => v.value !== undefined))
      try {
        const old = instantiate(
          parseRelease(found.path, own.text) as Parameters<typeof instantiate>[0],
          each,
        );
        if (old.ok) theirs = old.written.file.values;
      } catch {
        // An old file that cannot be read says nothing about what stood there.
      }
    const out = new Map<string, Raw>();
    for (const [key, v] of Object.entries(spec.values)) {
      const at = w.written.values.get(key)?.at ?? {};
      if (Object.entries(at).some(([k, n]) => !(there[k]?.includes(n) ?? true))) continue;
      if (v.read === undefined) {
        const then = own ? theirs[key]?.value : v.value;
        if (then !== undefined) out.set(key, then);
        continue;
      }
      const f = text(splitRead(v.read).path);
      const id = `${f?.id ?? ''} ${key}`;
      if (!known.has(id)) {
        const got = valueIn(v as Where, f?.text ?? null);
        known.set(id, got.ok ? got.value : null);
      }
      const x = known.get(id);
      if (x !== null && x !== undefined) out.set(key, x);
    }
    return out;
  };
  const states = new Map<string, Promise<Map<string, Raw>>>();
  const stateAt = (sha: string) => {
    if (!states.has(sha)) states.set(sha, read(sha));
    return states.get(sha)!;
  };
  const getter = (m: Map<string, Raw>): Get => {
    const got = new Map<string, Value | undefined>();
    return (k) => {
      if (!got.has(k))
        got.set(k, m.has(k) ? (readValue(m.get(k), spec.values[k]!.unit) ?? undefined) : undefined);
      return got.get(k);
    };
  };

  const counts = new Map(release.atoms.map((a) => [a.id, { moved: 0, broken: 0, notKnown: 0 }]));
  const open = new Map<string, Past & { at: number }>();
  const all: Past[] = [];
  const moves: Array<{ sha: string; told: Landed; keys: Set<string> }> = [];
  /** Broken already where the look back begins. */
  const old = new Set<string>();
  let moved = 0;
  for (const c of line) {
    const now = await stateAt(c.sha);
    const [first, second] = c.parents;
    const back = first ? await stateAt(first).catch(() => null) : null;
    const was = back ?? new Map<string, Raw>();
    const keys = new Set(
      [...now.keys()].filter((k) => was.has(k) && !alike(was.get(k), now.get(k), spec.values[k]!.unit)),
    );
    const [get, before] = [getter(now), getter(was)];
    let counted = false;
    let side: Get | undefined;
    let since: Set<string> | undefined;
    for (const a of release.atoms) {
      const n = counts.get(a.id)!;
      if (a.refs.some((k) => keys.has(k))) {
        n.moved++;
        counted = true;
      }
      const on = tryAtom(a, get).on;
      if (on === undefined) n.notKnown++;
      const running = open.get(a.id);
      if (on === true && running) {
        running.mended = { ...c.told, days: Math.max(0, Math.round((c.at - running.at) / 86_400_000)) };
        open.delete(a.id);
      }
      // Only a merge after which it no longer held is told, not a rule that never did.
      const stood = back ? tryAtom(a, before).on : undefined;
      if (on === false && (stood === false || !back) && !running) old.add(a.id);
      if (on !== false || running || stood === false || !back) continue;
      n.broken++;
      let clash: boolean | null = null;
      let others: Landed[] = [];
      if (second) {
        side ??= getter(await stateAt(second).catch(() => new Map<string, Raw>()));
        clash = stood === true && tryAtom(a, side).on === true;
        if (clash) {
          since ??= await metSince(root, first!, second);
          others = moves
            .filter((m) => since!.has(m.sha) && a.refs.some((k) => m.keys.has(k)))
            .map((m) => m.told);
        }
      }
      const past: Past & { at: number } = {
        rule: a.id,
        by: c.told,
        clash,
        with: others,
        worked: workedOut(release, a, get).worked,
        at: c.at,
      };
      open.set(a.id, past);
      all.push(past);
    }
    if (counted) moved++;
    if (keys.size) moves.push({ sha: c.sha, told: c.told, keys });
  }

  if (old.size) {
    const names = [...new Set([...old].map((x) => from.get(x.replace(/#\d+$/, ''))?.of ?? x))];
    notes.push(`Broken already before the first commit looked at: ${names.slice(0, 20).join(', ')}.`);
  }

  // One merge that breaks a rule in forty regions is told once.
  const together = new Map<string, Past>();
  for (const p of all) {
    const rest: Past & { at?: number } = { ...p };
    delete rest.at;
    const id = p.rule.replace(/#\d+$/, '');
    const f = from.get(id);
    const key = JSON.stringify([f?.of ?? p.rule, p.by.commit, p.clash, p.mended?.commit]);
    const same = together.get(key);
    if (same) same.in?.push(f!.in);
    else together.set(key, f ? { ...rest, rule: f.of, in: [f.in] } : rest);
  }
  const rules = new Map<string, History['rules'][number]>();
  for (const [id, n] of counts) {
    const name = from.get(id.replace(/#\d+$/, ''))?.of ?? id;
    const r = rules.get(name) ?? { rule: name, moved: 0, broken: 0, notKnown: 0 };
    r.moved += n.moved;
    r.broken += n.broken;
    r.notKnown += n.notKnown;
    rules.set(name, r);
  }
  return {
    ok: true,
    history: {
      base: o.base,
      looked: line.length,
      merges: line.filter((c) => c.parents.length > 1).length,
      ...(line[0] ? { from: line[0].told.on } : {}),
      moved,
      found: [...together.values()],
      rules: [...rules.values()],
      notes,
    },
  };
}
