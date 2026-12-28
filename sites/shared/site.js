// A team's page: what it shares, what it keeps, and its agent.
import { partOf } from './team-site.js';

const $ = (id) => document.getElementById(id);
const base = new URL('./', import.meta.url).href;

/** A table from rows of plain text. Nothing here is read as HTML. */
function table(into, head, rows) {
  if (!rows.length) {
    into.textContent = 'Nothing.';
    return;
  }
  const t = document.createElement('table');
  const line = (cells, kind) => {
    const tr = document.createElement('tr');
    for (const c of cells) {
      const cell = document.createElement(kind);
      if (kind === 'th') cell.scope = 'col';
      cell.textContent = c;
      tr.append(cell);
    }
    return tr;
  };
  const thead = document.createElement('thead');
  thead.append(line(head, 'th'));
  const body = document.createElement('tbody');
  body.append(...rows.map((r) => line(r, 'td')));
  t.append(thead, body);
  const wrap = document.createElement('div');
  wrap.className = 'wide';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', head.join(', '));
  wrap.append(t);
  into.append(wrap);
}

const team = await (await fetch(new URL('team.json', base), { cache: 'no-store' })).json();
const part = await partOf(team);
table(
  $('changes'),
  ['Value', 'Now', 'Proposed', 'Why'],
  part.changes.flatMap((c) =>
    Object.entries(c.set).map(([k, v]) => [k, String(team.values[k].value), String(v), c.why ?? '']),
  ),
);
table(
  $('shared'),
  ['Name', 'Value or rule'],
  [
    ...Object.entries(part.values).map(([k, v]) => [k, String(v.value)]),
    ...part.rules.map((r) => [r.id, r.rule]),
  ],
);
table(
  $('kept'),
  ['Name', 'Value or rule'],
  [
    ...Object.entries(team.values)
      .filter(([, v]) => !v.shared)
      .map(([k, v]) => [k, String(v.value)]),
    ...team.rules.filter((r) => !r.shared).map((r) => [r.id, r.rule]),
  ],
);

const status = $('assistant-status');
try {
  const { boot } = await import('./runtime/index.js');
  const { engine } = await boot('#agent-app', {
    originUrl: base,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', base).href,
  });
  const needsKey =
    !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');
  status.textContent = needsKey
    ? 'To chat, add your AI provider key below. Everything else on this page, and what other sites can read, works without one.'
    : 'Ready.';
} catch (e) {
  status.textContent = 'The agent could not start. The rest of this page works without it.';
  console.error(e);
}
