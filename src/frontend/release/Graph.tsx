/** What depends on what in this release: change, value, rule, owner. Pick one to see how far it reaches. */
import { useMemo, useState } from 'react';
import { reaches, type Graph as Links, type Kind } from '../../release/graph';
import { label, type Worked } from './work';

const COLUMNS: Array<{ kind: Kind; name: string }> = [
  { kind: 'change', name: 'Changes' },
  { kind: 'value', name: 'Values' },
  { kind: 'rule', name: 'Rules' },
  { kind: 'owner', name: 'Who decides' },
];
const ROW = 66;
const WIDE = 20;
const GAP = (100 - WIDE * 4) / 3;
/** A big release is only drawn round the rule that breaks. */
const MOST = 9;

export function Graph({ w, onLeave }: { w: Worked; onLeave: (change: string) => void }) {
  const g = w.graph;
  const [picked, setPicked] = useState<string | null>(null);
  const { columns, left } = useMemo(() => layout(w), [w]);
  const at = new Map<string, { x: number; y: number }>();
  const height = Math.max(...columns.map((c) => c.length), 1) * ROW;
  columns.forEach((ids, i) =>
    ids.forEach((id, j) =>
      at.set(id, { x: i * (WIDE + GAP), y: (height - ids.length * ROW) / 2 + j * ROW + ROW / 2 }),
    ),
  );
  const shown = picked && at.has(picked) ? picked : null;
  const lit = useMemo(() => (shown ? around(g, shown) : null), [g, shown]);
  const bad = new Set(w.result.broken.map((b) => `rule:${b.rule.split('#')[0]}`));
  const guilty = new Set(
    w.result.broken.flatMap((b) => b.conflicts.flatMap((c) => c.changes.map((x) => `change:${x}`))),
  );
  const lines = [...at.keys()].flatMap((from) =>
    (g.out.get(from) ?? []).flatMap(({ to, link }) => {
      const [a, b] = [at.get(from)!, at.get(to)];
      // Only links from one column to the next, and from a rule to its owner.
      if (!b || b.x <= a.x || link === 'conflicts with') return [];
      if (link === 'owned by' && !from.startsWith('rule:')) return [];
      return [{ from, to, a, b }];
    }),
  );
  return (
    <div className="rel-graph">
      <div className="graph-heads" aria-hidden="true">
        {COLUMNS.map((c, i) => (
          <span key={c.kind} style={{ left: `${i * (WIDE + GAP)}%`, width: `${WIDE}%` }}>
            {c.name}
          </span>
        ))}
      </div>
      <div className="graph-field" style={{ height }} role="group" aria-label="What depends on what">
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {lines.map(({ from, to, a, b }) => {
            const [x1, x2] = [a.x + WIDE, b.x];
            const mid = (x1 + x2) / 2;
            const on = lit ? lit.has(from) && lit.has(to) : bad.has(to) || bad.has(from);
            return (
              <path
                key={`${from} ${to}`}
                className={`${on ? 'on' : ''}${bad.has(to) || bad.has(from) ? ' bad' : ''}`}
                d={`M${x1} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${x2} ${b.y}`}
              />
            );
          })}
        </svg>
        {[...at].map(([id, p]) => {
          const n = g.nodes.get(id)!;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={shown === id}
              className={`graph-node ${n.kind}${bad.has(id) || guilty.has(id) ? ' bad' : ''}${lit && !lit.has(id) ? ' dim' : ''}`}
              style={{ left: `${p.x}%`, top: p.y, width: `${WIDE}%` }}
              onClick={() => setPicked(shown === id ? null : id)}
            >
              <b>{n.kind === 'value' ? label(n.name) : n.name}</b>
              <small>{under(w, id)}</small>
            </button>
          );
        })}
      </div>
      {left > 0 && <p>Drawn round what breaks. {left.toLocaleString('en')} more are not in the picture.</p>}
      <div className="graph-says" role="status">
        {shown ? (
          <Says w={w} id={shown} onLeave={onLeave} />
        ) : (
          'Pick anything in the picture to see what it touches.'
        )}
      </div>
    </div>
  );
}

function layout(w: Worked): { columns: string[][]; left: number } {
  const g = w.graph;
  const start = w.result.broken.length
    ? w.result.broken.slice(0, 3).map((b) => `rule:${b.rule.split('#')[0]}`)
    : w.release.changes.slice(0, MOST).map((c) => `change:${c.spec.id}`);
  const near = new Set<string>();
  for (const s of start) for (const id of around(g, s)) near.add(id);
  const columns = COLUMNS.map(({ kind }) => {
    const all = [...near].filter((id) => g.nodes.get(id)?.kind === kind);
    return all.slice(0, MOST);
  });
  // The owners of the rules in the picture.
  columns[3] = [
    ...new Set(
      columns[2]!.flatMap((r) => (g.out.get(r) ?? []).flatMap((l) => (l.link === 'owned by' ? l.to : []))),
    ),
  ];
  const kinds = new Set<Kind>(['change', 'value', 'rule']);
  const total = [...g.nodes.values()].filter((n) => kinds.has(n.kind)).length;
  return { columns, left: total - columns.slice(0, 3).flat().length };
}

/** Everything a node reaches, everything that reaches it, and who owns those rules. */
function around(g: Links, id: string): Set<string> {
  const out = new Set(reaches(g, id).keys());
  const back = new Map<string, string[]>();
  for (const [from, links] of g.out)
    for (const { to, link } of links)
      if (
        link === 'sets' ||
        link === 'read by' ||
        link === 'replaces' ||
        (link === 'owned by' && id.startsWith('owner:'))
      )
        back.set(to, [...(back.get(to) ?? []), from]);
  const queue = [id];
  const seen = new Set(queue);
  for (let i = 0; i < queue.length; i++)
    for (const from of back.get(queue[i]!) ?? [])
      if (!seen.has(from)) {
        seen.add(from);
        queue.push(from);
      }
  for (const s of seen) out.add(s);
  for (const r of [...out])
    if (r.startsWith('rule:')) for (const l of g.out.get(r) ?? []) if (l.link === 'owned by') out.add(l.to);
  return out;
}

function under(w: Worked, id: string): string {
  const name = id.slice(id.indexOf(':') + 1);
  if (id.startsWith('change:')) {
    const c = w.release.changes.find((x) => x.spec.id === name)?.spec;
    return c?.by ?? c?.owner ?? '';
  }
  if (id.startsWith('value:')) {
    const by = w.release.changes.filter((c) => Object.hasOwn(c.spec.set, name)).at(-1);
    const was = w.release.known.get(name)!.spec.value;
    return by ? `${String(was ?? '?')} to ${String(by.spec.set[name])}` : String(was ?? 'not known');
  }
  if (id.startsWith('rule:'))
    return w.result.broken.some((b) => b.rule.split('#')[0] === name)
      ? 'Broken'
      : w.result.unknown.some((u) => u.rule.split('#')[0] === name)
        ? 'Not known'
        : 'Holds';
  return '';
}

function Says({ w, id, onLeave }: { w: Worked; id: string; onLeave: (change: string) => void }) {
  const name = id.slice(id.indexOf(':') + 1);
  const { known, changes, file } = w.release;
  if (id.startsWith('change:')) {
    const c = changes.find((x) => x.spec.id === name)!.spec;
    const rules = [...reaches(w.graph, id).keys()]
      .filter((x) => x.startsWith('rule:'))
      .map((x) => x.slice(5));
    return (
      <p>
        <b>{name}</b>
        {c.by ? `, from ${c.by}` : ''}
        {c.owner ? ` for ${c.owner}` : ''}. {c.why} It sets {Object.keys(c.set).join(' and ')}, which{' '}
        {rules.length
          ? `${rules.slice(0, 5).join(', ')} ${rules.length === 1 ? 'reads' : 'read'}`
          : 'no rule reads'}
        .{' '}
        <button type="button" className="link-button" onClick={() => onLeave(name)}>
          Leave it out
        </button>
      </p>
    );
  }
  if (id.startsWith('value:')) {
    const k = known.get(name)!.spec;
    return (
      <p>
        <b className="mono">{name}</b> is {String(k.value ?? 'not known')} now.{' '}
        {k.owner ? `${k.owner} owns it.` : 'No owner is given.'}{' '}
        {k.source ? `It is read from ${k.source}.` : 'No source is given.'}
        {k.fixed ? ' Its owner says it is fixed.' : ''}
      </p>
    );
  }
  if (id.startsWith('rule:')) {
    const r = file.rules.find((x) => x.id === name)!;
    return (
      <p>
        <b>{name}</b> <span className="mono">{r.rule}</span>. {r.because}{' '}
        {r.source ? `It is written in ${r.source}.` : ''}
      </p>
    );
  }
  return (
    <p>
      <b>{name}</b> decides about{' '}
      {file.rules
        .filter((r) => r.owner === name)
        .map((r) => r.id)
        .slice(0, 8)
        .join(', ')}
      .
    </p>
  );
}
