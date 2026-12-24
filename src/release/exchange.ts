/**
 * release-exchange/1: how sites that belong to different teams put a release
 * together without any of them seeing all of another.
 *
 * Each site shares its part: the values, rules and changes its team marked as
 * shared. Whoever puts the parts together holds the rules to all of them. Before
 * a repair is taken, each site it touches is asked whether it can live with it,
 * and answers from rules it does not have to share.
 *
 * A part only speaks for its own service. A site that is down, late, too old or
 * contradicted never makes a release look better: without all parts, nothing is
 * CLEAR.
 */
import { digestPayload } from '../core/digest';
import { checkRelease, type Result } from './check';
import {
  FORMAT,
  openRelease,
  type ChangeSpec,
  type Raw,
  type ReleaseFile,
  type RuleSpec,
  type ValueSpec,
} from './model';

export const PROTOCOL = 'release-exchange/1';
/** The names other sites call. All three only read. */
export const CALLS = {
  hello: 'describe_release_part',
  part: 'read_release_part',
  ask: 'consider_change',
} as const;

/** What a team keeps on its own site. Only what says `shared` leaves it. */
export interface TeamFile {
  team: string;
  service: string;
  about?: string;
  values: Record<string, ValueSpec & { shared?: boolean }>;
  /** `tell` is what the team lets others know about a rule it does not share. */
  rules: Array<RuleSpec & { shared?: boolean; tell?: string }>;
  changes: ChangeSpec[];
}
export interface Hello {
  protocols: string[];
  team: string;
  service: string;
  shares: { values: number; rules: number; changes: number };
  keeps: { values: number; rules: number };
}
export interface Part {
  protocol: typeof PROTOCOL;
  team: string;
  service: string;
  /** A digest of what is shared, so that a caller can tell whether it changed. */
  version: string;
  at: string;
  values: Record<string, ValueSpec>;
  rules: RuleSpec[];
  changes: ChangeSpec[];
}
export interface Reply {
  protocol: typeof PROTOCOL;
  service: string;
  answer: 'agrees' | 'refuses' | 'ask a person';
  why: string[];
}

const strip = <T extends object>(o: T, ...keys: string[]): T => {
  const out = { ...o } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as T;
};

export function hello(t: TeamFile): Hello {
  const v = Object.values(t.values);
  return {
    protocols: [PROTOCOL],
    team: t.team,
    service: t.service,
    shares: {
      values: v.filter((x) => x.shared).length,
      rules: t.rules.filter((r) => r.shared).length,
      changes: t.changes.length,
    },
    keeps: { values: v.filter((x) => !x.shared).length, rules: t.rules.filter((r) => !r.shared).length },
  };
}

/** The part of a team's file that leaves its site. A change keeps only the values in it that are shared. */
export async function partOf(t: TeamFile, now = new Date()): Promise<Part> {
  const values = Object.fromEntries(
    Object.entries(t.values)
      .filter(([, v]) => v.shared)
      .map(([k, v]) => [k, strip(v, 'shared')]),
  );
  const rules = t.rules.filter((r) => r.shared).map((r) => strip(r, 'shared', 'tell'));
  const changes = t.changes
    .map((c) => ({
      ...c,
      set: Object.fromEntries(Object.entries(c.set).filter(([k]) => Object.hasOwn(values, k))),
    }))
    .filter((c) => Object.keys(c.set).length);
  const body = { team: t.team, service: t.service, values, rules, changes };
  return {
    protocol: PROTOCOL,
    ...body,
    version: (await digestPayload(body)).slice(0, 16),
    at: now.toISOString(),
  };
}

/** Values as they travel: the action runtime carries lists of text, and no objects with names of their own. */
export interface Setting {
  name: string;
  value: string;
}
export const asSettings = (set: Record<string, Raw>): Setting[] =>
  Object.entries(set).map(([name, value]) => ({ name, value: String(value) }));
/** The first name that is given twice. Which of two values was meant is not for anyone here to guess. */
export const namedTwice = (list: readonly Setting[]): string | undefined =>
  list.find((x, i) => list.findIndex((y) => y.name === x.name) !== i)?.name;
/** Back from text, as the kind of value the team has there now. */
export function fromSettings(t: TeamFile, list: readonly Setting[]): Record<string, Raw> {
  const out = new Map<string, Raw>();
  for (const { name, value } of list) {
    const was = Object.hasOwn(t.values, name) ? t.values[name]!.value : undefined;
    const n = Number(value);
    if (typeof was === 'boolean' && (value === 'true' || value === 'false')) out.set(name, value === 'true');
    else if (typeof was === 'number' && value.trim() && Number.isFinite(n)) out.set(name, n);
    else out.set(name, value);
  }
  return Object.fromEntries(out);
}

/** What a team's own rules say to some of its values being set otherwise. */
export function consider(t: TeamFile, set: Record<string, Raw>): Reply {
  const reply = (answer: Reply['answer'], ...why: string[]): Reply => ({
    protocol: PROTOCOL,
    service: t.service,
    answer,
    why,
  });
  const keys = Object.keys(set);
  if (!keys.length || keys.length > 50) return reply('ask a person', 'Nothing here to consider.');
  const strange = keys.find((k) => !Object.hasOwn(t.values, k) || !t.values[k]!.shared);
  // The same words whether it does not exist or is kept private.
  if (strange) return reply('ask a person', `We share no value called ${strange.slice(0, 80)}.`);
  if (keys.some((k) => t.values[k]!.fixed)) return reply('refuses', 'That value is fixed.');
  const values = Object.fromEntries(Object.entries(t.values).map(([k, v]) => [k, strip(v, 'shared')]));
  const changes = t.changes.map((c) => ({ ...c, set: { ...c.set } }));
  for (const [k, v] of Object.entries(set)) {
    const by = changes.filter((c) => Object.hasOwn(c.set, k));
    for (const c of by) c.set[k] = v;
    if (!by.length) changes.push({ id: `asked:${k}`, set: { [k]: v } });
  }
  const own = openRelease({
    contextcourt: FORMAT,
    values,
    rules: t.rules.map((r) => strip(r, 'shared', 'tell')),
    changes,
  });
  if (!own.ok) return reply('ask a person', `We cannot read that: ${own.problems[0]!.why}`);
  // A rule about other teams' values as well is the caller's to check: it has them and this site has not.
  own.release.unread = own.release.unread.filter((u) => {
    const r = t.rules.find((x) => x.id === u.rule)!;
    return !r.shared;
  });
  const r = checkRelease(own.release, own.release.changes, { explain: false });
  const out = new Set<string>();
  for (const [k, v] of Object.entries(set)) {
    const s = t.values[k]!;
    const at = openRelease({
      contextcourt: FORMAT,
      values: {
        v: { value: v, unit: s.unit },
        ...(s.min === undefined ? {} : { lo: { value: s.min, unit: s.unit } }),
        ...(s.max === undefined ? {} : { hi: { value: s.max, unit: s.unit } }),
      },
      rules: [
        ...(s.min === undefined ? [] : [{ id: 'lo', rule: 'v >= lo' }]),
        ...(s.max === undefined ? [] : [{ id: 'hi', rule: 'v <= hi' }]),
      ],
      changes: [],
    });
    if (!at.ok || checkRelease(at.release).broken.length) out.add(`${k} is outside the range we allow.`);
  }
  // What was already so before anyone asked is not held against the question.
  const against = r.broken.filter((b) => b.confirmed && (!b.before || b.worse));
  for (const b of against) {
    const rule = t.rules.find((x) => x.id === b.rule.split('#')[0])!;
    out.add(
      rule.tell ?? (rule.shared ? (rule.because ?? rule.rule) : 'It goes against a rule we do not share.'),
    );
  }
  if (out.size) return reply('refuses', ...out);
  if (r.broken.length || r.unknown.length)
    return reply('ask a person', 'Our own rules do not settle this by themselves.');
  return reply('agrees', 'None of our own rules is against it.');
}

/** One site to ask. How it is reached is up to the caller: an action bridge, a file or a test. */
export interface Peer {
  id: string;
  origin: string;
  /** The service it is expected to speak for. */
  service: string;
  call: (action: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;
}
export type PeerState =
  | { peer: Peer; ok: true; part: Part; keeps: Hello['keeps']; ms: number; tries: number }
  | { peer: Peer; ok: false; why: string; ms: number; tries: number };

export interface AskOptions {
  timeoutMs?: number;
  /** How often a read is tried again. Reads change nothing, so asking twice is safe. */
  retries?: number;
  maxAgeMs?: number;
  signal?: AbortSignal;
  now?: () => number;
  /** Told of each site as soon as it has answered or failed. */
  onState?: (s: PeerState) => void;
}

class Refused extends Error {}

async function call(
  peer: Peer,
  action: string,
  args: Record<string, unknown>,
  o: AskOptions,
): Promise<unknown> {
  const stop = new AbortController();
  const outer = () => stop.abort();
  o.signal?.addEventListener('abort', outer, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (o.signal?.aborted) throw new Refused('Cancelled.');
    return await Promise.race([
      peer.call(action, args, stop.signal),
      new Promise((_, no) => {
        timer = setTimeout(() => no(new Error('No answer in time.')), o.timeoutMs ?? 8000);
        o.signal?.addEventListener('abort', () => no(new Refused('Cancelled.')), { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', outer);
    stop.abort();
  }
}
const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** Whether a part speaks only for its own service and can be read. The reason it does not, or null. */
export function faultIn(p: unknown, service: string, maxAgeMs: number, now: number): string | null {
  if (!isObject(p) || p.protocol !== PROTOCOL) return `It does not speak ${PROTOCOL}.`;
  if (p.service !== service) return `It speaks for ${String(p.service).slice(0, 60)}, not for ${service}.`;
  if (typeof p.team !== 'string' || typeof p.version !== 'string' || typeof p.at !== 'string')
    return 'Its answer is not whole.';
  const age = now - Date.parse(p.at);
  if (!(age <= maxAgeMs)) return 'Its answer is too old.';
  if (age < -60_000) return 'Its answer is from the future, so one of the clocks is wrong.';
  if (!isObject(p.values) || !Array.isArray(p.rules) || !Array.isArray(p.changes))
    return 'Its answer is not whole.';
  const own = (k: string) => k.startsWith(`${service}.`);
  const other = Object.keys(p.values).find((k) => !own(k));
  if (other) return `It sets ${other.slice(0, 80)}, which is not its own.`;
  const values = p.values;
  for (const c of p.changes) {
    if (!isObject(c) || !isObject(c.set)) return 'One of its changes cannot be read.';
    const k = Object.keys(c.set).find((x) => !own(x) || !Object.hasOwn(values, x));
    if (k) return `It changes ${k.slice(0, 80)}, which is not its own.`;
  }
  const read = openRelease({
    contextcourt: FORMAT,
    values: p.values,
    rules: p.rules,
    changes: p.changes.map((c) => ({
      ...(c as object),
      after: undefined,
      requires: undefined,
      ensures: undefined,
    })),
  });
  if (!read.ok) return `Its answer cannot be read: ${read.problems[0]!.at} ${read.problems[0]!.why}`;
  return null;
}

/** Ask every site for its part, all at once. None that fails holds up the others. */
export function gather(peers: readonly Peer[], o: AskOptions = {}): Promise<PeerState[]> {
  const clock = o.now ?? Date.now;
  const limit = o.timeoutMs ?? 8000;
  return Promise.all(
    peers.map(async (peer): Promise<PeerState> => {
      const done = (s: PeerState): PeerState => {
        o.onState?.(s);
        return s;
      };
      const start = clock();
      let why = '';
      let tries = 0;
      // Tried again after a quick failure. A site that used up its time once is not waited for twice.
      while (tries <= (o.retries ?? 1) && (tries === 0 || clock() - start < limit)) {
        tries++;
        try {
          const h = await call(peer, CALLS.hello, {}, o);
          if (!isObject(h) || !Array.isArray(h.protocols) || !h.protocols.includes(PROTOCOL)) {
            const speaks =
              isObject(h) && Array.isArray(h.protocols)
                ? h.protocols.slice(0, 5).join(', ')
                : 'nothing known';
            throw new Refused(`It speaks ${speaks.slice(0, 100)}, and this needs ${PROTOCOL}.`);
          }
          const p = await call(peer, CALLS.part, { protocol: PROTOCOL }, o);
          const fault = faultIn(p, peer.service, o.maxAgeMs ?? 300_000, clock());
          if (fault) throw new Refused(fault);
          const keeps = isObject(h.keeps) ? h.keeps : {};
          return done({
            peer,
            ok: true,
            part: p as Part,
            keeps: { values: Number(keeps.values) || 0, rules: Number(keeps.rules) || 0 },
            ms: clock() - start,
            tries,
          });
        } catch (e) {
          why = e instanceof Error ? e.message.slice(0, 300) : 'It could not be reached.';
          // It answered, so the same question gets the same answer.
          if (e instanceof Refused) break;
        }
      }
      return done({ peer, ok: false, why, ms: clock() - start, tries });
    }),
  );
}

export interface Together {
  file: ReleaseFile;
  /** Services whose part is not in it. */
  missing: Array<{ service: string; why: string }>;
}

/** Put the parts together. What a missing site would have said is written in as not known. */
export function together(states: readonly PeerState[], name: string, on = new Date()): Together {
  const file: ReleaseFile = {
    contextcourt: FORMAT,
    name,
    on: on.toISOString().slice(0, 10),
    values: {},
    rules: [],
    changes: [],
  };
  const missing: Together['missing'] = [];
  const claims = new Map<string, number>();
  for (const s of states) if (s.ok) claims.set(s.part.service, (claims.get(s.part.service) ?? 0) + 1);
  const ids = new Map<string, string>();
  const free = (id: string, service: string): string => {
    if (!ids.has(id)) {
      ids.set(id, service);
      return id;
    }
    return `${service}:${id}`;
  };
  for (const s of states) {
    if (!s.ok) {
      missing.push({ service: s.peer.service, why: s.why });
      continue;
    }
    if (claims.get(s.part.service)! > 1) {
      if (!missing.some((m) => m.service === s.part.service))
        missing.push({ service: s.part.service, why: 'Two sites say they speak for it.' });
      continue;
    }
    const from = (src: string | undefined) => `${s.peer.origin}${src ? ` ${src}` : ''}`;
    const { part } = s;
    for (const [k, v] of Object.entries(part.values))
      file.values[k] = { ...v, owner: v.owner ?? part.team, service: part.service, source: from(v.source) };
    for (const r of part.rules)
      // A site may replace its own rules, never another's.
      file.rules.push({
        ...r,
        id: free(r.id, part.service),
        owner: r.owner ?? part.team,
        source: from(r.source),
        ...(r.supersedes
          ? { supersedes: r.supersedes.filter((x) => part.rules.some((y) => y.id === x)) }
          : {}),
      });
    for (const c of part.changes)
      file.changes.push({
        ...c,
        id: free(c.id, part.service),
        owner: c.owner ?? part.team,
        source: from(c.source),
      });
  }
  const known = new Set(file.changes.map((c) => c.id));
  for (const c of file.changes) if (c.after) c.after = c.after.filter((a) => known.has(a) && a !== c.id);
  for (const k of namesIn(file))
    if (!Object.hasOwn(file.values, k) && missing.some((m) => k.startsWith(`${m.service}.`)))
      file.values[k] = { service: k.split('.')[0]!, source: 'not answered' };
  return { file, missing };
}
/** The names rules speak of, read loosely: a rule that cannot be read is reported when the release is opened. */
function namesIn(file: ReleaseFile): Set<string> {
  const out = new Set<string>();
  for (const r of file.rules) for (const m of r.rule.matchAll(/[A-Za-z_]\w*(?:[./-]\w+)+/g)) out.add(m[0]);
  return out;
}

/** The result for parts put together. With a part missing, nothing broken only means nothing found so far. */
export function checkTogether(t: Together): { ok: true; result: Result } | { ok: false; why: string } {
  const o = openRelease(t.file);
  if (!o.ok) return { ok: false, why: `${o.problems[0]!.at}: ${o.problems[0]!.why}` };
  const result = checkRelease(o.release);
  if (t.missing.length && result.verdict === 'CLEAR') result.verdict = 'UNCHECKED';
  return { ok: true, result };
}

/** Ask each site that owns a value whether it can live with it being set otherwise. */
export async function askOwners(
  peers: readonly Peer[],
  set: Record<string, Raw>,
  o: AskOptions = {},
): Promise<Array<{ service: string; answer: Reply['answer'] | 'no answer'; why: string[] }>> {
  const by = new Map<string, Record<string, Raw>>();
  for (const [k, v] of Object.entries(set)) {
    const service = k.split('.')[0]!;
    by.set(service, { ...by.get(service), [k]: v });
  }
  return Promise.all(
    [...by].map(async ([service, part]) => {
      const peer = peers.find((p) => p.service === service);
      if (!peer) return { service, answer: 'no answer' as const, why: ['No site speaks for it.'] };
      try {
        const r = await call(peer, CALLS.ask, { set: asSettings(part) }, o);
        if (
          isObject(r) &&
          r.protocol === PROTOCOL &&
          r.service === service &&
          (r.answer === 'agrees' || r.answer === 'refuses' || r.answer === 'ask a person')
        )
          return {
            service,
            answer: r.answer,
            why: Array.isArray(r.why) ? r.why.slice(0, 5).map((w) => String(w).slice(0, 300)) : [],
          };
        return { service, answer: 'no answer' as const, why: ['Its answer cannot be read.'] };
      } catch (e) {
        return { service, answer: 'no answer' as const, why: [(e as Error).message.slice(0, 300)] };
      }
    }),
  );
}

/** Ask again just before going ahead: the parts that are no longer what was checked. */
export async function changedSince(states: readonly PeerState[], o: AskOptions = {}): Promise<string[]> {
  const old = states.flatMap((s) => (s.ok ? [s] : []));
  const now = await gather(
    old.map((s) => s.peer),
    o,
  );
  return now.flatMap((s, i) => (s.ok && s.part.version === old[i]!.part.version ? [] : [s.peer.service]));
}
