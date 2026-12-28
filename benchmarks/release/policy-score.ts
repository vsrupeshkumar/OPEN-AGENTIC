/** How a reading of a policy sentence compares with what a careful reader wrote down. */
import { readFileSync } from 'node:fs';
import type { Limit, Policy } from '../../src/release/policy';

export interface Expected {
  subject: string;
  limit: Limit | null;
  demand: { kind: string; who?: string };
  when: number;
  unless: number;
  join: string | null;
  from: string | null;
  until: string | null;
}
export interface Item {
  id: string;
  kind: string;
  text: string;
  expect: Expected | null;
}
export const flat = (p: Policy): Expected => ({
  subject: p.subject,
  limit: p.limit,
  demand: p.demand,
  when: p.when.length,
  unless: p.unless.length,
  join: p.join,
  from: p.from,
  until: p.until,
});
export const FIELDS = ['subject', 'limit', 'demand', 'when', 'unless', 'join', 'from', 'until'] as const;
const key = (x: unknown): string =>
  JSON.stringify(x, (_k, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
export const wrongFields = (got: Expected, want: Expected): string[] =>
  FIELDS.filter((f) => key(got[f]) !== key(want[f]));

/** The development sentences, out of their text file. */
export function devItems(): Item[] {
  const dash = (s: string) => (s === '-' ? null : s);
  return readFileSync(`${import.meta.dirname}/policy-dev.txt`, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l, i): Item => {
      const [kind, text, want] = l.split(' | ') as [string, string, string];
      const item = { id: `D${String(i + 1).padStart(2, '0')}`, kind, text };
      if (want.trim() === 'ask') return { ...item, expect: null };
      const [subject, limit, demand, when, unless, join, from, until] = want
        .split(';')
        .map((x) => x.trim()) as string[];
      const l3 = /^(\S+) (\S+) (\S+)$/.exec(limit!);
      const [k, who] = demand!.split(':');
      return {
        ...item,
        expect: {
          subject: subject!,
          limit: l3 ? ({ op: l3[1], amount: Number(l3[2]), unit: l3[3] } as Limit) : null,
          demand: { kind: k!, ...(who ? { who } : {}) },
          when: Number(when),
          unless: Number(unless),
          join: dash(join!),
          from: dash(from!),
          until: dash(until!),
        },
      };
    });
}
