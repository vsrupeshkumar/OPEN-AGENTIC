/**
 * ContextCourt as an MCP server, so any coding agent can have its plan checked.
 * One JSON-RPC message in, one reply out; the stdio loop is in the command
 * line. Nothing here changes a decision: an agent may ask what a change would
 * do, and only a person makes it.
 */
import type { Impact, Rests } from './impact';
import { z } from 'zod';
import type { Json } from './client';
import { auditDocket, OUTCOME_WORDS } from './docket';
import { checkOnePlan, openRecord, type GateOptions } from './gate';
import { checkPullRequest } from './pullRequest';
import { changeRecord, type Retrial } from './retrial';
import { WITHHELD, readsLikeOrders, type Amendment } from './record';
import { whyCase } from './why';

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const text = (description: string) => ({ type: 'string', description });
const TOOLS = [
  {
    name: 'contextcourt-check-plan',
    description:
      'Check a plan against what the team already decided, before writing code. STOP: do not build it. REVIEW: ask a person. CLEAR: every sentence agrees with the record. UNCHECKED: not a pass; read the decisions returned. Write the plan as plain sentences.',
    inputSchema: {
      type: 'object',
      properties: {
        plan: text('What you are about to do, in plain sentences.'),
        author: text('Your agent name, e.g. "cursor".'),
      },
      required: ['plan'],
    },
  },
  {
    name: 'contextcourt-check-pull-request',
    description:
      'Check a finished change against what the team already decided, before opening or updating a pull request. Give the output of git diff. STOP names the file or line and how often the same decision was broken before. UNCHECKED is not a pass.',
    inputSchema: {
      type: 'object',
      properties: {
        diff: text('The output of git diff against the base branch.'),
        ref: text('The pull request or branch, e.g. "acme/app#12".'),
        author: text('Your agent name, e.g. "cursor".'),
      },
      required: ['diff', 'ref'],
    },
  },
  {
    name: 'contextcourt-preview-change',
    description:
      'See which past rulings would flip if a decision were added, withdrawn or reworded. Changes nothing.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['add', 'withdraw', 'amend'] },
        id: text('The decision id.'),
        text: text('The words of the new decision, for add and amend.'),
      },
      required: ['kind', 'id'],
    },
  },
  {
    name: 'contextcourt-why',
    description:
      'Explain a past ruling in plain words, from the trace in Meko: the plan, what was read, the rule, the outcome and what would change it. Reads only.',
    inputSchema: {
      type: 'object',
      properties: { ruling: text('A plan id, a receipt, or "last".') },
      required: ['ruling'],
    },
  },
  {
    name: 'contextcourt-audit',
    description: 'Rebuild every past ruling from Meko and try it again. Reads only.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const checkArgs = z.object({ plan: z.string().min(1), author: z.string().min(1).max(80).optional() });
const prArgs = z.object({
  diff: z.string().min(1),
  ref: z.string().min(1).max(120),
  author: z.string().min(1).max(80).optional(),
});
const whyArgs = z.object({ ruling: z.string().min(1).max(100) });
const changeArgs = z.object({
  kind: z.enum(['add', 'withdraw', 'amend']),
  id: z.string().min(1),
  text: z.string().optional(),
});

export function toAmendment(a: { kind: string; id: string; text?: string | undefined }): Amendment {
  if (a.kind === 'withdraw') return { kind: 'withdraw', id: a.id };
  if (!a.text?.trim()) throw new Error(`To ${a.kind} a decision, give its text.`);
  return a.kind === 'amend'
    ? { kind: 'amend', id: a.id, text: a.text }
    : { kind: 'add', decision: { id: a.id, text: a.text, source: 'manual' } };
}

export function retrialWords(r: Retrial): string {
  const lines = [
    `${r.tried} past rulings tried again; ${r.flips.length} ${r.after ? 'flipped' : 'would flip'}. ` +
      `${r.foundByLookup} of them had read a changed decision; ${r.flips.length - r.foundByLookup} had not, because it was not there.`,
  ];
  for (const f of r.flips)
    lines.push(
      `- ${f.planId} (${f.author}): ${f.from} -> ${f.to}, because of ${f.because.join(', ')}. ${f.sentence}`,
    );
  const moved = r.impact.filter((i) => i.effect === 'reason');
  if (moved.length) lines.push(`${moved.length} keep their verdict but rest on something else now:`);
  for (const i of moved) {
    const ids = (x: typeof i.before) => [...new Set(x.map((q) => q.id))].join(', ') || 'nothing';
    lines.push(
      `- ${i.planId} (${i.author}): still ${i.to}; it rested on ${ids(i.before)}, now on ${ids(i.after)}.`,
    );
  }
  if (r.unreadable)
    lines.push(`${r.unreadable} rulings could not be tried again: their case files are gone.`);
  return lines.join('\n');
}

/** Said after an audit: rulings that reproduce, but would come out differently today. */
export const overdueWords = (r: Retrial): string[] =>
  r.flips.length === 0
    ? []
    : [
        `${r.flips.length} rulings would come out differently on the record as it stands today: ` +
          `${r.flips.map((f) => `${f.planId} (${f.from} -> ${f.to})`).join(', ')}. ` +
          'A person can file that with: contextcourt recall',
      ];

const safeImpact = ({ plan: _plan, ...i }: Impact) => {
  const safe = (q: Rests) => ({ ...q, quote: readsLikeOrders(q.quote) ? WITHHELD : q.quote });
  return { ...i, before: i.before.map(safe), after: i.after.map(safe) };
};

async function callTool(o: GateOptions, name: unknown, args: unknown): Promise<{ text: string; data: Json }> {
  if (name === 'contextcourt-check-plan') {
    const a = checkArgs.parse(args);
    const r = await checkOnePlan(o, { text: a.plan, author: a.author ?? 'mcp-client' });
    return {
      text: r.message,
      data: {
        verdict: r.verdict,
        receipt: r.receipt,
        planId: r.planId,
        conflicts: r.decision.conflicts.map((c) => ({
          ...c,
          planQuote: readsLikeOrders(c.planQuote) ? WITHHELD : c.planQuote,
          decisionQuote: readsLikeOrders(c.decisionQuote) ? WITHHELD : c.decisionQuote,
          reason: readsLikeOrders(c.reason) ? WITHHELD : c.reason,
        })),
        decisionsRead: r.decision.retrieved.map((x) => x.decisionId),
      },
    };
  }
  if (name === 'contextcourt-check-pull-request') {
    const a = prArgs.parse(args);
    const r = await checkPullRequest(o, { ...a, author: a.author ?? 'mcp-client' });
    const safe = (t: string) => (readsLikeOrders(t) ? WITHHELD : t);
    return {
      text: r.message,
      data: {
        verdict: r.verdict,
        receipt: r.receipt,
        unread: r.unread,
        tried: r.tried.map((t) => ({
          ...t,
          text: safe(t.text),
          hits: t.hits.map((h) => ({ path: h.path, line: h.line && safe(h.line) })),
        })),
      },
    };
  }
  if (name === 'contextcourt-preview-change') {
    const change = toAmendment(changeArgs.parse(args));
    const { datapackId } = await openRecord(o);
    const r = await changeRecord(o.meko, datapackId, change, {
      record: false,
      ...(o.now ? { now: o.now } : {}),
    });
    return { text: retrialWords(r), data: { ...r, impact: r.impact.map(safeImpact) } };
  }
  if (name === 'contextcourt-why') {
    const { ruling } = whyArgs.parse(args);
    const { datapackId } = await openRecord(o);
    const words = await whyCase(await auditDocket(o.meko, datapackId), ruling);
    return { text: words, data: { ruling, why: words } };
  }
  if (name === 'contextcourt-audit') {
    const { datapackId } = await openRecord(o);
    const r = await auditDocket(o.meko, datapackId);
    const lines = r.cases.map((c) => `${c.planId} ${c.verdict}: ${OUTCOME_WORDS[c.outcome]}`);
    const due = overdueWords(await changeRecord(o.meko, datapackId, null, { record: false }));
    return {
      text: [...lines, ...r.problems, ...due].join('\n'),
      data: { ...r, cases: r.cases.map(({ file: _, ...c }) => c) },
    };
  }
  throw new Error(`There is no tool called ${String(name)}.`);
}

/** The reply to one message, or null for a notification. */
export async function answerMcp(o: GateOptions, message: unknown): Promise<Json | null> {
  if (Array.isArray(message))
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Send one message at a time, not a batch.' },
    };
  const m = (message && typeof message === 'object' ? message : {}) as Json;
  if (m.id === undefined || m.id === null) return null;
  const params = (m.params ?? {}) as Json;
  const reply = (result: Json): Json => ({ jsonrpc: '2.0', id: m.id, result });
  switch (m.method) {
    case 'initialize':
      return reply({
        protocolVersion: VERSIONS.includes(String(params.protocolVersion))
          ? params.protocolVersion
          : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'contextcourt', version: '0.23.0' },
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call':
      try {
        const r = await callTool(o, params.name, params.arguments ?? {});
        return reply({ content: [{ type: 'text', text: r.text }], structuredContent: r.data });
      } catch (e) {
        const why =
          e instanceof z.ZodError
            ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
            : e instanceof Error
              ? e.message
              : String(e);
        return reply({ content: [{ type: 'text', text: `Not checked: ${why}` }], isError: true });
      }
    default:
      return {
        jsonrpc: '2.0',
        id: m.id,
        error: { code: -32601, message: `Unknown method ${String(m.method)}` },
      };
  }
}
