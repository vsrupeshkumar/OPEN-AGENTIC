/**
 * What depends on what, and working out again only what a change touches.
 */
import type { Result } from './check';
import { stateWith, tryAtom, type Release } from './model';
import type { Value } from './value';

export type Kind = 'change' | 'value' | 'rule' | 'service' | 'owner';
export type Link = 'sets' | 'read by' | 'part of' | 'owned by' | 'replaces' | 'after' | 'conflicts with';
export interface Graph {
  nodes: Map<string, { kind: Kind; name: string }>;
  out: Map<string, Array<{ to: string; link: Link }>>;
}

export function graphOf(release: Release, result?: Result): Graph {
  const g: Graph = { nodes: new Map(), out: new Map() };
  const node = (kind: Kind, name: string): string => {
    const id = `${kind}:${name}`;
    if (!g.nodes.has(id)) g.nodes.set(id, { kind, name });
    return id;
  };
  const link = (from: string, l: Link, to: string) => {
    const at = g.out.get(from);
    if (at) at.push({ to, link: l });
    else g.out.set(from, [{ to, link: l }]);
  };
  for (const [key, k] of release.known) {
    const v = node('value', key);
    if (k.spec.service) link(v, 'part of', node('service', k.spec.service));
    if (k.spec.owner) link(v, 'owned by', node('owner', k.spec.owner));
  }
  for (const r of release.file.rules) {
    const n = node('rule', r.id);
    if (r.owner) link(n, 'owned by', node('owner', r.owner));
    for (const s of r.supersedes ?? []) link(n, 'replaces', node('rule', s));
  }
  for (const a of release.atoms)
    for (const k of a.refs) link(node('value', k), 'read by', node('rule', a.rule.id));
  for (const c of release.changes) {
    const n = node('change', c.spec.id);
    if (c.spec.owner) link(n, 'owned by', node('owner', c.spec.owner));
    for (const k of c.set.keys()) link(n, 'sets', node('value', k));
    for (const a of c.spec.after ?? []) link(n, 'after', node('change', a));
  }
  for (const b of result?.broken ?? [])
    for (const x of b.conflicts)
      for (const p of x.changes)
        for (const q of x.changes) if (p !== q) link(node('change', p), 'conflicts with', node('change', q));
  return g;
}

/** Links along which a change spreads. An owner is told; nothing spreads through them. */
const CARRIES: ReadonlySet<Link> = new Set(['sets', 'read by', 'replaces']);

/** Everything a node reaches, each with the node it was reached from. */
export function reaches(g: Graph, from: string): Map<string, string | null> {
  const seen = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++)
    for (const { to, link } of g.out.get(queue[i]!) ?? [])
      if (CARRIES.has(link) && !seen.has(to)) {
        seen.set(to, queue[i]!);
        queue.push(to);
      }
  return seen;
}
/** The shortest way from one node to another, or null. */
export function pathTo(g: Graph, from: string, to: string): string[] | null {
  const seen = reaches(g, from);
  if (!seen.has(to)) return null;
  const path = [to];
  for (let at = seen.get(to); at; at = seen.get(at)) path.unshift(at);
  return path;
}

/** Keeps every rule's outcome, and works out again only the ones that read what changed. */
export class Live {
  private readonly over = new Map<string, Value>();
  private readonly on: Array<boolean | undefined>;
  /** Rules worked out since the start, to compare with working them all out. */
  worked = 0;
  constructor(private readonly release: Release) {
    const get = stateWith(release, []);
    this.on = release.atoms.map((a) => this.tryOne(a, get));
  }
  private tryOne(a: Release['atoms'][number], get: ReturnType<typeof stateWith>) {
    this.worked++;
    return tryAtom(a, get).on;
  }
  /** Change some values. Returns the rules that came out differently. */
  set(
    values: ReadonlyMap<string, Value>,
  ): Array<{ rule: string; from: boolean | undefined; to: boolean | undefined }> {
    for (const [k, v] of values) this.over.set(k, v);
    const get = (k: string) => this.over.get(k) ?? this.release.known.get(k)?.value;
    const out = [];
    for (const i of new Set([...values.keys()].flatMap((k) => this.release.readers.get(k) ?? []))) {
      const a = this.release.atoms[i]!;
      const to = this.tryOne(a, get);
      if (to !== this.on[i]) out.push({ rule: a.id, from: this.on[i], to });
      this.on[i] = to;
    }
    return out;
  }
  outcomes(): ReadonlyArray<boolean | undefined> {
    return this.on;
  }
  broken(): string[] {
    return this.release.atoms.flatMap((a, i) => (this.on[i] === false ? [a.id] : []));
  }
}

/** Past results by what they rested on, so a changed rule or value names exactly the ones to look at again. */
export class PastResults {
  private readonly by = new Map<string, Set<string>>();
  file(receipt: string, release: Release): void {
    const changed = new Set(release.changes.flatMap((c) => [...c.set.keys()]));
    const put = (id: string) => {
      const at = this.by.get(id);
      if (at) at.add(receipt);
      else this.by.set(id, new Set([receipt]));
    };
    for (const k of changed) put(`value:${k}`);
    for (const a of release.atoms)
      if (a.refs.some((k) => changed.has(k))) {
        put(`rule:${a.rule.id}`);
        for (const k of a.refs) put(`value:${k}`);
      }
  }
  /** The results that a change to these values or rules puts in doubt. */
  inDoubt(ids: Iterable<string>): string[] {
    return [...new Set([...ids].flatMap((i) => [...(this.by.get(i) ?? [])]))].sort();
  }
}
