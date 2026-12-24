/**
 * One value out of a repository's own files, by where it stands in them:
 * `deploy/api.yaml#spec.template.spec.containers[name=api].env[name=TTL].value`.
 *
 * JSON and YAML are parsed. Any other text file is read with a pattern that has
 * one group. Nothing in a file is ever run.
 */
import { runInNewContext } from 'node:vm';
import { isScalar, parseAllDocuments, visit } from 'yaml';
import type { Raw } from '../release/model';

export interface Where {
  /** `path/to/file.yaml#a.b[name=c].d`. With `match`, the path alone. */
  read: string;
  /** For a file that is neither JSON nor YAML: a pattern with one group around the value. */
  match?: string;
  /** `present` asks whether the place exists at all, such as a field in an OpenAPI schema. */
  as?: 'present';
}
const MOST = 5_000_000;

export type Found = { ok: true; value: Raw } | { ok: false; why: string };
const no = (why: string): Found => ({ ok: false, why });

export function splitRead(read: string): { path: string; at: string } {
  const i = read.indexOf('#');
  return i < 0 ? { path: read, at: '' } : { path: read.slice(0, i), at: read.slice(i + 1) };
}

type Stop = { key: string } | { index: number } | { field: string; is: string };
/** `a.b["x.y"][0][name=api]` as steps. */
export function stepsOf(at: string): Stop[] {
  const out: Stop[] = [];
  const one = /\.?([^.[\]"]+)|\["((?:[^"\\]|\\.)*)"\]|\[(\d+)\]|\[([\w.-]+)=([^\]]*)\]/y;
  while (one.lastIndex < at.length) {
    const from = one.lastIndex;
    const m = one.exec(at);
    if (!m) throw new Error(`The place "${at}" cannot be read from "${at.slice(from, from + 20)}" on.`);
    if (m[1] !== undefined) out.push({ key: m[1] });
    else if (m[2] !== undefined) out.push({ key: JSON.parse(`"${m[2]}"`) as string });
    else if (m[3] !== undefined) out.push({ index: Number(m[3]) });
    else out.push({ field: m[4]!, is: m[5]! });
  }
  return out;
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function follow(root: unknown, steps: readonly Stop[]): { there: boolean; value?: unknown } {
  let at = root;
  for (const s of steps) {
    if ('key' in s) {
      if (!isObject(at) || !Object.hasOwn(at, s.key)) return { there: false };
      at = at[s.key];
    } else if ('index' in s) {
      if (!Array.isArray(at) || s.index >= at.length) return { there: false };
      at = at[s.index] as unknown;
    } else {
      if (!Array.isArray(at)) return { there: false };
      const hits = at.filter((x) => isObject(x) && Object.hasOwn(x, s.field) && String(x[s.field]) === s.is);
      if (hits.length > 1) throw new Error(`${hits.length} entries have ${s.field}=${s.is}.`);
      if (!hits.length) return { there: false };
      at = hits[0] as unknown;
    }
  }
  return { there: true, value: at };
}

/** Whether a number read from this text would no longer say what was written, such as 1.10 or 9007199254740993. */
const loses = (value: number, source: string): boolean =>
  /^-?\d+(\.\d+)?$/.test(source) && String(value) !== source;
/** Keeps such a number as text. Node hands the source of each number to the third argument. */
const exact = (_: string, v: unknown, from?: { source?: string }): unknown =>
  typeof v === 'number' && from?.source !== undefined && loses(v, from.source) ? from.source : v;

const PATTERN_MS = 1000;
/** Every match, at most two groups of each. A pattern that takes too long is stopped, so no file can hang the check. */
function matches(pattern: string, text: string): string[][] {
  new RegExp(pattern);
  try {
    return JSON.parse(
      runInNewContext(
        'JSON.stringify([...text.matchAll(new RegExp(pattern, "gm"))].slice(0, 1000).map((m) => [...m].slice(0, 3)))',
        { pattern, text },
        { timeout: PATTERN_MS },
      ) as string,
    ) as string[][];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')
      throw new Error('The pattern takes too long on this file. Write a simpler one.', { cause: e });
    throw e;
  }
}

function documents(path: string, text: string): unknown[] {
  if (/\.json$/i.test(path)) return [JSON.parse(text, exact) as unknown];
  return parseAllDocuments(text).flatMap((d) => {
    if (d.errors.length) throw new Error(d.errors[0]!.message.split('\n')[0]!);
    // 1.10 is a version to whoever wrote it, and 1.1 to a parser. Keep it as written.
    visit(d, {
      Scalar: (_, n) => {
        if (isScalar(n) && typeof n.value === 'number' && n.source && loses(n.value, n.source))
          n.value = n.source;
      },
    });
    const js: unknown = d.toJS({ maxAliasCount: 100 });
    return js === null ? [] : [js];
  });
}

/** Read one value out of the text of its file. `null` is a file that is not there. */
export function valueIn(where: Where, text: string | null): Found {
  const { path, at } = splitRead(where.read);
  const present = where.as === 'present';
  if (text === null) return no(`There is no file ${path}.`);
  if (text.length > MOST) return no(`${path} is too large to read.`);
  try {
    if (where.match !== undefined) {
      const hits = matches(where.match, text);
      if (present) return { ok: true, value: hits.length > 0 };
      if (hits.length !== 1)
        return no(`The pattern is found ${hits.length} times in ${path}. It has to be once.`);
      if (hits[0]!.length !== 2 || typeof hits[0]![1] !== 'string')
        return no('The pattern needs one group around the value.');
      return { ok: true, value: hits[0]![1].trim() };
    }
    if (!/\.(json|ya?ml)$/i.test(path))
      return no(`${path} is not JSON or YAML. Say how to find the value with "match".`);
    const docs = documents(path, text);
    // `Deployment/api:spec.replicas` picks one of several documents, the way Kubernetes names them.
    const named = /^([A-Za-z]+)\/([\w.-]+):(.*)$/.exec(at);
    const among = named
      ? docs.filter(
          (d) =>
            isObject(d) &&
            d.kind === named[1] &&
            isObject(d.metadata) &&
            String(d.metadata.name) === named[2],
        )
      : docs;
    if (present && !among.length) return { ok: true, value: false };
    if (among.length !== 1)
      return no(
        named
          ? `${path} has ${among.length || 'no'} ${named[1]}/${named[2]}.`
          : `${path} has ${docs.length} documents. Name one, such as Deployment/api:spec.replicas.`,
      );
    const got = follow(among[0], stepsOf(named ? named[3]! : at));
    if (present) return { ok: true, value: got.there };
    if (!got.there) return no(`There is no ${at} in ${path}.`);
    const v = got.value;
    if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))
      return { ok: true, value: v };
    return no(`${at} in ${path} is not a single value.`);
  } catch (e) {
    return no(`${path}: ${(e as Error).message}`);
  }
}
