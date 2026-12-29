/**
 * A release put together from git: the values as they stand on the base
 * branch, and one change for each branch that moves any of them.
 *
 * The rules come from the base branch, so a branch cannot loosen the rules it
 * is held against. Files are read out of git, not checked out, and nothing in
 * them is run.
 */
import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, posix, sep } from 'node:path';
import { promisify } from 'node:util';
import { parse as parseYaml } from 'yaml';
import {
  LIMITS,
  type ChangeSpec,
  type Problem,
  type Raw,
  type ReleaseFile,
  type ValueSpec,
} from '../release/model';
import { parse, refs } from '../release/expr';
import { instantiate, isInstance, PLACEHOLDER, type Each, type From } from '../release/instances';
import { readValue, same } from '../release/value';
import { short } from '../scan/words';
import { splitRead, valueIn, type Where } from './read';

export const NAMES = [
  'contextcourt.release.json',
  'contextcourt.release.yaml',
  'contextcourt.release.yml',
] as const;
const run = promisify(execFile);
export const git = async (dir: string, ...args: string[]): Promise<string> =>
  (await run('git', args, { cwd: dir, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' })).stdout;

export interface Branch {
  id: string;
  /** Null is the working tree, with what is not committed yet. */
  ref: string | null;
}
type Value = ValueSpec & Partial<Where>;
export interface RepoFile extends Omit<ReleaseFile, 'values' | 'changes'> {
  values: Record<string, Value>;
  changes?: ChangeSpec[];
  /**
   * Names to write `{name}` out for: a list, or a path with one * in it, and
   * then there is one name for every folder or file that fits.
   */
  each?: Record<string, readonly string[] | string | { in: string; but?: readonly string[] }>;
}
export interface Assembled {
  file: ReleaseFile;
  /** Branches that move none of the values. */
  idle: string[];
  /** Values that could not be read somewhere. With one of these nothing is called clear. */
  unread: Array<{ in: string; key: string; why: string; atBase?: true }>;
  /** Changes that were meant to be in and could not be fetched. */
  leftOut?: string[];
  /** The branch that brings the rules in, when the base has none yet. */
  rulesFrom?: string;
  /** Rules and values written out from one definition for many names. */
  from?: { rules: ReadonlyMap<string, From>; values: ReadonlyMap<string, From> };
  /** Things worth knowing about how it was put together. */
  notes: string[];
}

/** `pr-12=refs/pull/12/head`, or a branch by its own name. */
export function branchOf(s: string): Branch {
  const i = s.indexOf('=');
  const [id, ref] = i > 0 ? [s.slice(0, i), s.slice(i + 1)] : [s, s];
  if (!ref || ref.startsWith('-')) throw new Error(`${s} is not the name of a branch.`);
  return { id: id.replaceAll(/[^\w.:@/#-]/g, '-').slice(0, 120), ref };
}

type Globs = Record<string, readonly string[] | ((paths: readonly string[]) => string[])>;
/** What `each` says, read once: a list as it is, or how to find the names among the paths of a commit. */
export function globsOf(each: unknown): Globs {
  if (each === undefined) return {};
  if (typeof each !== 'object' || each === null || Array.isArray(each))
    throw new Error('each: Write it as { "region": ["eu", "us"] } or { "region": "deploy/*/app.yaml" }.');
  return Object.fromEntries(
    Object.entries(each).map(([k, v]: [string, unknown]) => {
      const at = `each.${k}`;
      if (!PLACEHOLDER.test(k)) throw new Error(`${at}: A placeholder is one word, such as region.`);
      if (Array.isArray(v)) return [k, v as string[]];
      const o = typeof v === 'string' ? { in: v } : (v as { in?: unknown; but?: unknown } | null);
      const but = o?.but ?? [];
      if (typeof o?.in !== 'string' || o.in.split('*').length !== 2 || !Array.isArray(but))
        throw new Error(
          `${at}: Write a list of names, or a path with one * in it, such as deploy/*/app.yaml.`,
        );
      // The star is one folder or file name, or part of one. What the path says around it has to be there.
      const parts = posix.normalize(o.in).split('/');
      const star = parts.findIndex((x) => x.includes('*'));
      const [head, tail] = parts[star]!.split('*') as [string, string];
      return [
        k,
        (paths: readonly string[]) => {
          const names = new Set<string>();
          for (const p of paths) {
            const at = p.split('/');
            const x = at[star];
            if (!x || at.length < parts.length || parts.some((y, i) => i !== star && y !== at[i])) continue;
            if (x.length > head.length + tail.length && x.startsWith(head) && x.endsWith(tail))
              names.add(x.slice(head.length, x.length - tail.length));
          }
          return [...names].filter((n) => !(but as unknown[]).includes(n)).sort();
        },
      ];
    }),
  );
}
/** Every path in one commit, or in the working tree with what is not committed yet. */
const pathsAt = async (root: string, sha: string | null): Promise<string[]> =>
  (sha === null
    ? await git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
    : await git(root, 'ls-tree', '-r', '-z', '--name-only', sha)
  )
    .split('\0')
    .filter(Boolean);
export const namesIn = (globs: Globs, paths: readonly string[], odd?: string[]): Each =>
  Object.fromEntries(
    Object.entries(globs).map(([k, g]) => {
      if (typeof g !== 'function') return [k, g];
      // A folder that cannot be a name is told and left out, so that one branch cannot stop the check of all.
      const [fit, not] = [[] as string[], [] as string[]];
      for (const n of g(paths)) (isInstance(n) ? fit : not).push(n);
      odd?.push(...not.map((n) => `${k} “${n.slice(0, 80)}”`));
      return [k, fit];
    }),
  );
export async function eachAt(root: string, globs: Globs, sha: string | null, odd?: string[]): Promise<Each> {
  const some = Object.values(globs).some((g) => typeof g === 'function');
  return namesIn(globs, some ? await pathsAt(root, sha) : [], odd);
}
const allOf = (list: readonly Each[]): Each =>
  Object.fromEntries(
    Object.keys(list[0] ?? {}).map((k) => [k, [...new Set(list.flatMap((e) => e[k] ?? []))]]),
  );

export const commit = async (dir: string, ref: string): Promise<string> => {
  try {
    return (await git(dir, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`)).trim();
  } catch {
    throw new Error(`Git knows no ${ref} here. Fetch it first.`);
  }
};

/**
 * Many files of one commit out of a single Git process. One process for each
 * file is what takes the time where a rule is written for hundreds of regions.
 */
export async function blobs(root: string, names: readonly string[]): Promise<Array<string | null>> {
  const ask = names.map((x) => (/[\r\n]/.test(x) ? 'HEAD:' : x));
  if (!ask.length) return [];
  const all = await new Promise<Buffer>((done, fail) => {
    const p = spawn('git', ['cat-file', '--batch'], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] });
    const parts: Buffer[] = [];
    p.stdout.on('data', (x: Buffer) => parts.push(x));
    p.on('error', fail);
    p.on('close', (code) =>
      code === 0 ? done(Buffer.concat(parts)) : fail(new Error('Git could not read the files.')),
    );
    p.stdin.on('error', () => {});
    p.stdin.end(`${ask.join('\n')}\n`);
  });
  let at = 0;
  return ask.map(() => {
    const end = all.indexOf(10, at);
    const head = all.toString('utf8', at, end);
    at = end + 1;
    const m = /^[0-9a-f]+ (\w+) (\d+)$/.exec(head);
    if (!m) return null;
    const text = m[1] === 'blob' ? all.toString('utf8', at, at + Number(m[2])) : null;
    at += Number(m[2]) + 1;
    return text;
  });
}

/** Files as they are in one commit, or in the working tree. */
function filesAt(
  root: string,
  sha: string | null,
  ahead: readonly string[] = [],
): (path: string) => Promise<string | null> {
  const seen = new Map<string, Promise<string | null>>();
  if (sha !== null && ahead.length > 1) {
    const paths = [...new Set(ahead.map((p) => posix.normalize(p)))].filter(
      (p) => !p.startsWith('../') && !p.startsWith('/') && p !== '..',
    );
    const got = blobs(
      root,
      paths.map((p) => `${sha}:${p}`),
    );
    paths.forEach((p, i) =>
      seen.set(
        p,
        got.then(
          (x) => x[i]!,
          () => null,
        ),
      ),
    );
  }
  return (path) => {
    const p = posix.normalize(path);
    if (p.startsWith('../') || p.startsWith('/') || p === '..')
      return Promise.reject(new Error(`${path} is outside the repository.`));
    let got = seen.get(p);
    if (!got) {
      got = (
        sha === null
          ? readFile(join(root, p.split('/').join(sep)), 'utf8')
          : git(root, 'cat-file', 'blob', `${sha}:${p}`)
      ).catch(() => null);
      seen.set(p, got);
    }
    return got;
  };
}

export function parseRelease(path: string, text: string): unknown {
  try {
    return /\.ya?ml$/i.test(path) ? (parseYaml(text, { maxAliasCount: 100 }) as unknown) : JSON.parse(text);
  } catch (e) {
    throw new Error(`${path} cannot be read: ${(e as Error).message.split('\n')[0]}`, { cause: e });
  }
}
export const readsFiles = (raw: unknown): raw is RepoFile =>
  Object.values((raw as RepoFile | null)?.values ?? {}).some((v) => typeof v?.read === 'string');

/** What is wrong with the parts of the file that say where values are. The rest is for `openRelease`. */
export function placeProblems(raw: RepoFile): Problem[] {
  return Object.entries(raw.values).flatMap(([key, v]) => {
    const at = `values.${key}`;
    if (v.read === undefined)
      return v.match === undefined && v.as === undefined
        ? []
        : [{ at, why: '"match" and "as" go with "read".' }];
    if (typeof v.read !== 'string' || !splitRead(v.read).path)
      return [{ at: `${at}.read`, why: 'Write it as path/to/file.yaml#a.b.c.' }];
    if (v.value !== undefined) return [{ at, why: 'Give "read" or "value", not both.' }];
    if (v.as !== undefined && v.as !== 'present')
      return [{ at: `${at}.as`, why: 'The only one is "present".' }];
    if (v.match !== undefined && typeof v.match !== 'string')
      return [{ at: `${at}.match`, why: 'This is a pattern, as text.' }];
    return [];
  });
}

/** The release file at the base, or in the branch that brings it in. */
export async function findFile(
  root: string,
  wanted: string | undefined,
  shas: Array<string | null>,
): Promise<{ path: string; text: string; from: string | null }> {
  for (const sha of shas) {
    const read = filesAt(root, sha);
    for (const path of wanted ? [wanted] : NAMES) {
      const text = await read(path);
      if (text !== null) return { path, text, from: sha };
    }
  }
  throw new Error(
    wanted
      ? `There is no ${wanted}.`
      : `There is no ${NAMES[0]} here. Start one with: contextcourt release init`,
  );
}

/** Why a value cannot take the place of another, or null when it can. */
function misfit(was: Raw | undefined, v: Raw, unit: string | undefined, base: string): string | null {
  const y = readValue(v, unit);
  if (!y) return `${short(String(v), 60)} cannot be read as a value.`;
  const x = was === undefined ? null : readValue(was, unit);
  return x && (x.t !== y.t || (x.t === 'amount' && y.t === 'amount' && x.dim !== y.dim))
    ? `It is ${short(String(was), 60)} on ${base}, and ${short(String(v), 60)} is another kind of value.`
    : null;
}
export const alike = (a: Raw | undefined, b: Raw | undefined, unit?: string): boolean => {
  if (a === undefined || b === undefined || a === b) return a === b;
  const [x, y] = [readValue(a, unit), readValue(b, unit)];
  return x && y ? same(x, y) === true : a === b;
};

export async function assemble(o: {
  dir: string;
  base: string;
  branches: Branch[];
  file?: string;
  today?: string;
  /** The branch the answer is for. Where the base has no rules yet, only this one may bring them. */
  of?: string;
}): Promise<Assembled> {
  const root = (await git(o.dir, 'rev-parse', '--show-toplevel')).trim();
  const base = await commit(root, o.base);
  const notes: string[] = [];
  const heads = await Promise.all(
    o.branches.map(async (b) => ({ ...b, sha: b.ref === null ? null : await commit(root, b.ref) })),
  );
  const ids = heads.map((h) => h.id);
  const twice = ids.find((x, i) => ids.indexOf(x) !== i);
  if (twice) throw new Error(`${twice} is named twice.`);
  // Looking at one's own working copy, its rules are the ones being written. Everywhere else the base's count.
  const local = heads.every((h) => h.sha === null);
  const bring = o.of === undefined ? heads : heads.filter((h) => h.id === o.of);
  const places = local ? [null, base] : [base, ...bring.map((h) => h.sha)];
  const found = await findFile(root, o.file, places);
  let rulesFrom: string | undefined;
  if (!local && found.from !== base) {
    const by = bring.find((h) => h.sha === found.from);
    rulesFrom = by?.id;
    notes.push(
      `${found.path} is not on ${o.base} yet, so its rules were read from ${by?.id ?? 'the branch'}.`,
    );
  }
  const raw = parseRelease(found.path, found.text);
  if (typeof raw !== 'object' || raw === null || typeof (raw as RepoFile).values !== 'object')
    throw new Error(`${found.path} is not a release file.`);
  const written = raw as RepoFile;
  const globs = globsOf(written.each);
  // A branch can bring a new region. It is checked with it, so the names are those of the base and of every branch.
  const names = new Map<string | null, Each>();
  const odd = new Map<string | null, string[]>();
  for (const sha of new Set([base, found.from, ...heads.map((h) => h.sha)])) {
    const not: string[] = [];
    names.set(sha, await eachAt(root, globs, sha, not));
    odd.set(sha, not);
  }
  const each = allOf([...names.values()]);
  const whole = (f: RepoFile): RepoFile & { from: NonNullable<Assembled['from']> } => {
    if (!Array.isArray(f.rules)) throw new Error('rules: This has to be a list of rules.');
    const w = instantiate<Value>(f as Parameters<typeof instantiate<Value>>[0], each);
    if (!w.ok) throw new Error(w.problems.map((p) => `${p.at}: ${p.why}`).join('\n'));
    return { ...w.written.file, from: { rules: w.written.rules, values: w.written.values } };
  };
  const { from: instances, ...spec } = whole(written);
  const wrong = placeProblems(spec);
  if (wrong.length) throw new Error(wrong.map((p) => `${p.at}: ${p.why}`).join('\n'));
  /** Whether the region, shop or cluster that a value is for exists in a commit. */
  const exists = (key: string, sha: string | null): boolean => {
    const at = instances.values.get(key)?.at;
    const there = names.get(sha);
    return !at || !there || Object.entries(at).every(([k, n]) => there[k]?.includes(n) ?? true);
  };

  /** The release file as it is somewhere else: absent, or not to be read, or its values and rules. */
  const texts = new Map<string | null, string>([[found.from, rulesIn(written)]]);
  const fileAt = async (sha: string | null): Promise<RepoFile | 'none' | 'broken'> => {
    if (sha === found.from) return spec;
    const text = await filesAt(root, sha)(found.path);
    if (text === null) return 'none';
    try {
      const f = parseRelease(found.path, text) as RepoFile | null;
      if (typeof f?.values !== 'object' || f.values === null) return 'broken';
      texts.set(sha, rulesIn(f));
      const w = whole(f);
      return placeProblems(w).length ? 'broken' : w;
    } catch {
      return 'broken';
    }
  };
  const unread: Assembled['unread'] = [];
  const lately = new Map<string, { at: Value; text: string | null; got: ReturnType<typeof valueIn> }>();
  const all = async (
    sha: string | null,
    name: string | null,
    there: RepoFile | 'none' | 'broken',
  ): Promise<Map<string, Raw>> => {
    const read = filesAt(
      root,
      sha,
      Object.entries(spec.values).flatMap(([k, v]) =>
        v.read !== undefined && exists(k, sha) ? [splitRead(v.read).path] : [],
      ),
    );
    const out = new Map<string, Raw>();
    for (const [key, v] of Object.entries(spec.values)) {
      if (!exists(key, sha)) continue;
      let at: Value = v;
      if (v.read === undefined) {
        // Written in the release file itself, so a branch moves it by editing that file.
        if (v.value === undefined || there === 'none') {
          if (v.value !== undefined) out.set(key, v.value);
          continue;
        }
        const theirs =
          there === 'broken' || !Object.hasOwn(there.values, key) ? undefined : there.values[key];
        if (theirs?.read === undefined) {
          if (theirs?.value !== undefined) out.set(key, theirs.value);
          else if (name !== null)
            unread.push({ in: name, key, why: `${found.path} no longer gives it there.` });
          continue;
        }
        at = theirs;
      }
      const text = await read(splitRead(at.read!).path);
      // Most branches leave most files as they are, so a value read from the same text is not read again.
      const last = lately.get(key);
      const got = last && last.text === text && last.at === at ? last.got : valueIn(at as Where, text);
      lately.set(key, { at, text, got });
      if (got.ok) out.set(key, got.value);
      else if (name !== null) unread.push({ in: name, key, why: got.why });
    }
    return out;
  };
  const keys = Object.keys(spec.values);
  const readsOf = (rule: string): string[] => {
    try {
      return [...refs(parse(rule, keys))];
    } catch {
      return [];
    }
  };
  const baseFile = await fileAt(base);
  const now = await all(base, o.base, baseFile);
  // A value new in the file being written has no earlier one to be compared with.
  if (found.from !== base)
    for (const [key, v] of Object.entries(spec.values))
      if (v.value !== undefined && !now.has(key)) now.set(key, v.value);
  for (let i = unread.length - 1; i >= 0; i--)
    if (now.has(unread[i]!.key)) unread.splice(i, 1);
    else unread[i]!.atBase = true;
  const ODD = 'It has to be letters, digits, _ and - to be written into a rule.';
  for (const key of odd.get(base) ?? []) unread.push({ in: o.base, key, why: ODD, atBase: true });
  const changes: ChangeSpec[] = [...(spec.changes ?? [])];
  const idle: string[] = [];
  for (const h of heads) {
    // From where the branch began, so that what the base has moved since is not counted as its doing.
    const from =
      h.sha === null
        ? (await git(root, 'rev-parse', 'HEAD')).trim()
        : (await git(root, 'merge-base', base, h.sha).catch(() => '')).trim();
    if (!from) throw new Error(`${h.id} and ${o.base} share no history here. Fetch more of it.`);
    const fromFile = await fileAt(from);
    if (!names.has(from)) names.set(from, await eachAt(root, globs, from));
    const before = from === base ? now : await all(from, null, fromFile);
    const missing = unread.length;
    const notNew = new Set(odd.get(base));
    const ownFile = await fileAt(h.sha);
    const after = await all(h.sha, h.id, ownFile);
    if (
      found.from === base &&
      typeof fromFile === 'object' &&
      (typeof ownFile !== 'object' || texts.get(h.sha) !== texts.get(from))
    )
      notes.push(
        `${h.id} also changes the rules in ${found.path}. It was held to the ones on ${o.base}, not to its own.`,
      );
    const strange = (odd.get(h.sha) ?? []).filter((x) => !notNew.has(x));
    for (const k of Object.keys(each)) {
      const [mine, was] = [names.get(h.sha)![k]!, names.get(from)![k]!];
      const [more, gone] = [mine.filter((n) => !was.includes(n)), was.filter((n) => !mine.includes(n))];
      if (more.length) notes.push(`${h.id} adds ${k} ${more.join(', ')}, and is held to its rules.`);
      if (!gone.length) continue;
      const lost = (id: string, from: ReadonlyMap<string, From>) => gone.includes(from.get(id)?.at[k] ?? '');
      notes.push(
        `${h.id} removes ${k} ${gone.join(', ')}. Its own rules are still checked, with the values from ${o.base}.`,
      );
      // A rule over all regions, such as a sum, comes out differently without one of them.
      for (const r of spec.rules) {
        if (lost(r.id, instances.rules)) continue;
        const key = readsOf(r.rule).find((x) => lost(x, instances.values));
        if (key) unread.push({ in: h.id, key, why: `It is removed there, and ${r.id} reads it.` });
      }
    }
    // What the base could not read either is not this branch's doing. It is reported once.
    for (let i = unread.length - 1; i >= missing; i--) if (!before.has(unread[i]!.key)) unread.splice(i, 1);
    for (const key of strange) unread.push({ in: h.id, key, why: ODD });
    const set = Object.fromEntries(
      [...after].filter(([k, v]) => !alike(before.get(k), v, spec.values[k]!.unit)),
    );
    // One branch with a value nobody can use is that branch's trouble, and not a reason to check none of them.
    for (const [key, v] of Object.entries(set)) {
      const why = misfit(now.get(key), v, spec.values[key]!.unit, o.base);
      if (!why) continue;
      unread.push({ in: h.id, key, why });
      delete set[key];
    }
    if (Object.keys(set).length > LIMITS.sets) {
      unread.push({ in: h.id, key: 'all of them', why: `It moves more than ${LIMITS.sets} values.` });
      for (const key of Object.keys(set)) delete set[key];
    }
    if (!Object.keys(set).length) {
      if (!unread.some((u) => u.in === h.id)) idle.push(h.id);
      continue;
    }
    const why =
      h.sha === null ? 'Not committed yet' : (await git(root, 'log', '-1', '--format=%s', h.sha)).trim();
    changes.push({ id: h.id, set, why: why.slice(0, 200) });
  }
  const values = Object.fromEntries(
    Object.entries(spec.values).map(([key, v]): [string, ValueSpec] => {
      const { read, ...rest } = v;
      delete rest.match;
      delete rest.as;
      const value = now.get(key);
      return [
        key,
        {
          ...rest,
          ...(read !== undefined ? { source: rest.source ?? read } : {}),
          ...(value !== undefined ? { value } : {}),
        },
      ];
    }),
  );
  return {
    file: { ...spec, on: spec.on ?? o.today ?? new Date().toISOString().slice(0, 10), values, changes },
    idle,
    unread,
    ...(rulesFrom === undefined ? {} : { rulesFrom }),
    ...(instances.rules.size || instances.values.size ? { from: instances } : {}),
    notes,
  };
}

/** The rules of a file as they are written, without the values it holds itself. */
const rulesIn = (f: RepoFile): string =>
  JSON.stringify([f.rules, f.each, Object.entries(f.values).map(([k, { value: _, ...rest }]) => [k, rest])]);

const TELLING =
  /(timeout|ttl|retention|window|interval|delay|limit|expir|quota|budget|replicas|concurren|retries|attempts|max|min)/i;
/** Settings in the repository's JSON and YAML that look like ones others depend on, for a first file. */
export async function candidates(dir: string, most = 40): Promise<Record<string, Value>> {
  const root = (await git(dir, 'rev-parse', '--show-toplevel')).trim();
  const files = (await git(root, 'ls-files', '-z', '*.json', '*.yaml', '*.yml'))
    .split('\0')
    .filter(
      (f) =>
        f &&
        !/(^|\/)(package(-lock)?|tsconfig[\w.]*|composer)\.json$|lock\.ya?ml$|node_modules|fixtures/.test(f),
    );
  const read = filesAt(root, null);
  const out: Record<string, Value> = {};
  for (const f of files.slice(0, 2000)) {
    const text = await read(f);
    if (text === null || text.length > 200_000) continue;
    let doc: unknown;
    try {
      doc = parseRelease(f, text);
    } catch {
      continue;
    }
    const walk = (x: unknown, at: string[]): void => {
      if (Object.keys(out).length >= most || at.length > 12) return;
      if (typeof x === 'object' && x !== null && !Array.isArray(x))
        for (const [k, v] of Object.entries(x)) walk(v, [...at, k]);
      else if (at.length && TELLING.test(at.at(-1)!) && readValue(x)?.t === 'amount') {
        const path = at.map((k, i) =>
          /^[\w-]+$/.test(k) ? `${i ? '.' : ''}${k}` : `[${JSON.stringify(k)}]`,
        );
        const name = [
          f
            .replace(/\.\w+$/, '')
            .split('/')
            .slice(-2),
          at.slice(-2),
        ]
          .flat()
          .map((s) => s.replaceAll(/\W+/g, '_').replace(/^(?=\d)/, '_'))
          .join('.');
        if (!Object.hasOwn(out, name)) out[name] = { read: `${f}#${path.join('')}` };
      }
    };
    walk(doc, []);
  }
  return out;
}
