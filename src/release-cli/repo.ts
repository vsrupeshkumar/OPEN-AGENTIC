/**
 * A release put together from git: the values as they stand on the base
 * branch, and one change for each branch that moves any of them.
 *
 * The rules come from the base branch, so a branch cannot loosen the rules it
 * is held against. Files are read out of git, not checked out, and nothing in
 * them is run.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, posix, sep } from 'node:path';
import { promisify } from 'node:util';
import { parse as parseYaml } from 'yaml';
import type { ChangeSpec, Problem, Raw, ReleaseFile, ValueSpec } from '../release/model';
import { readValue, same } from '../release/value';
import { splitRead, valueIn, type Where } from './read';

export const NAMES = [
  'contextcourt.release.json',
  'contextcourt.release.yaml',
  'contextcourt.release.yml',
] as const;
const run = promisify(execFile);
const git = async (dir: string, ...args: string[]): Promise<string> =>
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
}
export interface Assembled {
  file: ReleaseFile;
  /** Branches that move none of the values. */
  idle: string[];
  /** Values that could not be read somewhere. With one of these nothing is called clear. */
  unread: Array<{ in: string; key: string; why: string }>;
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

const commit = async (dir: string, ref: string): Promise<string> => {
  try {
    return (await git(dir, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`)).trim();
  } catch {
    throw new Error(`Git knows no ${ref} here. Fetch it first.`);
  }
};

/** Files as they are in one commit, or in the working tree. */
function filesAt(root: string, sha: string | null): (path: string) => Promise<string | null> {
  const seen = new Map<string, Promise<string | null>>();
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

const alike = (a: Raw | undefined, b: Raw | undefined, unit?: string): boolean => {
  if (a === undefined || b === undefined) return a === b;
  const [x, y] = [readValue(a, unit), readValue(b, unit)];
  return x && y ? same(x, y) === true : a === b;
};

export async function assemble(o: {
  dir: string;
  base: string;
  branches: Branch[];
  file?: string;
  today?: string;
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
  const found = await findFile(root, o.file, [base, ...heads.map((h) => h.sha)]);
  if (found.from !== base)
    notes.push(`${found.path} is not on ${o.base} yet, so it was read from the branch.`);
  const raw = parseRelease(found.path, found.text);
  if (typeof raw !== 'object' || raw === null || typeof (raw as RepoFile).values !== 'object')
    throw new Error(`${found.path} is not a release file.`);
  const spec = raw as RepoFile;
  const wrong = placeProblems(spec);
  if (wrong.length) throw new Error(wrong.map((p) => `${p.at}: ${p.why}`).join('\n'));

  const unread: Assembled['unread'] = [];
  const all = async (sha: string | null, name: string | null): Promise<Map<string, Raw>> => {
    const read = filesAt(root, sha);
    const out = new Map<string, Raw>();
    for (const [key, v] of Object.entries(spec.values)) {
      if (v.read === undefined) {
        if (v.value !== undefined) out.set(key, v.value);
        continue;
      }
      const got = valueIn(v as Where, await read(splitRead(v.read).path));
      if (got.ok) out.set(key, got.value);
      else if (name !== null) unread.push({ in: name, key, why: got.why });
    }
    return out;
  };
  const now = await all(base, o.base);
  const changes: ChangeSpec[] = [...(spec.changes ?? [])];
  const idle: string[] = [];
  for (const h of heads) {
    // From where the branch began, so that what the base has moved since is not counted as its doing.
    const from =
      h.sha === null
        ? (await git(root, 'rev-parse', 'HEAD')).trim()
        : (await git(root, 'merge-base', base, h.sha).catch(() => '')).trim();
    if (!from) throw new Error(`${h.id} and ${o.base} share no history here. Fetch more of it.`);
    const before = from === base ? now : await all(from, null);
    const missing = unread.length;
    const after = await all(h.sha, h.id);
    // What the base could not read either is not this branch's doing. It is reported once.
    for (let i = unread.length - 1; i >= missing; i--) if (!before.has(unread[i]!.key)) unread.splice(i, 1);
    const set = Object.fromEntries(
      [...after].filter(([k, v]) => !alike(before.get(k), v, spec.values[k]!.unit)),
    );
    if (!Object.keys(set).length) {
      idle.push(h.id);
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
    notes,
  };
}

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
