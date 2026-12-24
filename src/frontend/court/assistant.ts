/**
 * Mounts the challenge's reference runtime in the page, once per visit.
 *
 * The runtime is served beside the page, unchanged, and loaded only when the
 * court is opened. Its element lives outside React, so leaving the view and
 * coming back keeps the chat. The dialogs follow the skill's site.js template.
 */
import { borderCheck } from '../../agentic/border';
import { shown } from '../../agentic/court';
import { session, type Change } from '../../agentic/session';
import { recordChange } from '../../agentic/siteActions';

interface PendingItem {
  action: string;
  origin: string;
  effect: string;
  arguments: Record<string, unknown>;
}
interface Engine {
  mockLLM?: boolean;
  publisherFundedLLM?: boolean;
  byokKey?: string;
  onActionConfirm: (items: PendingItem[]) => Promise<boolean>;
  onConsent: (info: unknown) => Promise<string>;
  streamTurn: (text: string, options?: { interaction?: unknown }) => unknown;
}
interface Runtime {
  boot(
    root: HTMLElement,
    opts: { originUrl: string; sandboxWorkerUrl: string },
  ): Promise<{ engine: Engine; trace: EventTarget }>;
}

export type AssistantStatus = 'connecting' | 'needs-key' | 'ready' | 'failed';

const GREETING =
  'Tell me what your agent is about to do. I hold it against the record and quote both sides. I can also explain a past ruling, or show what a changed decision would turn.';

let host: HTMLElement | null = null;
let booting: Promise<AssistantStatus> | null = null;

const slot = (name: string) => {
  const el = document.createElement('div');
  el.dataset.nsSlot = name;
  return el;
};

function build(): HTMLElement {
  const root = document.createElement('div');
  root.id = 'agent-app';
  const panels = document.createElement('div');
  panels.className = 'assistant-panels';
  panels.append(slot('chat'), slot('agents'));
  root.append(slot('header'), panels, slot('settings'));
  return root;
}

/** Put the assistant in the page. The first call starts it; later ones move the same chat. */
export function mountAssistant(into: HTMLElement): Promise<AssistantStatus> {
  host ??= build();
  into.append(host);
  booting ??= start(host);
  return booting;
}

async function start(root: HTMLElement): Promise<AssistantStatus> {
  try {
    const base = new URL('./', document.baseURI).href;
    const url = new URL('runtime/index.js', base).href;
    const runtime = (await import(/* @vite-ignore */ url)) as Runtime;
    const { engine, trace } = await runtime.boot(root, {
      originUrl: base,
      sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', base).href,
    });
    listen(engine, trace);
    root.querySelector('#ns-input')?.setAttribute('aria-label', 'Your message to the court');
    root.querySelector('#ns-msgs')?.setAttribute('role', 'log');
    const defaultReview = engine.onActionConfirm;
    engine.onActionConfirm = (items) => review(items, defaultReview);
    // The sample record is public; a visitor's own rules and changes are not a partner's business.
    borderCheck(engine, { keep: () => session.typedRules() });
    const defaultConsent = engine.onConsent;
    engine.onConsent = async (info) => {
      const answer = defaultConsent(info);
      focusConsentCard();
      const decision = await answer;
      keepFocusInChat();
      return decision;
    };
    const needsKey =
      !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');
    if (needsKey) return 'needs-key';
    const first = root.querySelector('#ns-msgs .ns-msg.bot');
    if (first) first.textContent = GREETING;
    return 'ready';
  } catch (e) {
    // The page has to keep working without the assistant.
    console.error('The assistant could not start', e);
    return 'failed';
  }
}

/** Keep what the visitor typed: only their own words can clear a plan or stop it. */
function listen(engine: Engine, trace: EventTarget): void {
  const send = engine.streamTurn;
  engine.streamTurn = (text, options) => {
    // A press on a card the agent drew sends the agent's words, so it is not heard.
    if (!options?.interaction) session.hear(text);
    return send.call(engine, text, options);
  };
  trace.addEventListener('event', (e) => {
    const d = (e as CustomEvent<Record<string, unknown>>).detail;
    if (d.kind === 'steering' && typeof d.input === 'string') session.hear(d.input);
  });
}

export interface DialogContent {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
  details: Array<[string, string]>;
  exact: string;
}

const OWN: readonly string[] = ['record_decision', 'withdraw_decision'];

/** What the dialog says for one of this page's irreversible actions, or the reason the record refuses it. */
export async function dialogContent(item: PendingItem): Promise<DialogContent | { refusal: string }> {
  const args = item.arguments;
  const change: Change =
    item.action === 'withdraw_decision'
      ? { kind: 'withdraw', id: String(args.id).trim() }
      : recordChange(args as { text: string; replaces?: string });
  const refused = session.refusal(change);
  if (refused) return { refusal: refused.reason };
  const ends = session.ends(change);
  const flips = await session.flips(change);
  const turned = flips.length
    ? `${flips.length}: ${flips.map((f) => `${f.ruling} ${f.from} to ${f.to}`).join(', ')}`
    : 'None';
  const unreadable = change.kind !== 'withdraw' && !(await session.canRead(change.text));
  return {
    ...(change.kind === 'withdraw'
      ? {
          title: 'Withdraw this decision?',
          sentence: 'Plans will no longer be held against it. The record keeps that it once stood.',
          confirm: 'Withdraw the decision',
          decline: 'Keep the decision',
        }
      : {
          title: change.kind === 'replace' ? 'Replace this decision?' : 'Put this decision on the record?',
          sentence: 'Every later ruling in this browser will follow it.',
          confirm: change.kind === 'replace' ? 'Replace the decision' : 'Record the decision',
          decline: 'Change nothing',
        }),
    details: [
      ...(change.kind === 'withdraw'
        ? []
        : [['Decision', session.asStored(change.text)] as [string, string]]),
      ...(ends
        ? [
            [change.kind === 'withdraw' ? 'Decision' : 'It replaces', `${ends.id}: ${shown(ends.text)}`] as [
              string,
              string,
            ],
          ]
        : []),
      ['Past rulings it turns', turned],
      ...(unreadable
        ? [
            ['Note', 'The engine cannot read a rule in these words, so it will not stop a plan.'] as [
              string,
              string,
            ],
          ]
        : []),
    ],
    exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(args, null, 2)}`,
  };
}

async function review(
  items: PendingItem[],
  fallback: (items: PendingItem[]) => Promise<boolean>,
): Promise<boolean> {
  // A partner's action can share a name with one of this page's; it gets the runtime's dialog, which names its origin.
  const mine = items.filter((i) => i.origin === location.origin && OWN.includes(i.action));
  if (mine.length && items.length > 1)
    throw new Error(
      'Nothing ran. A change to the record needs its own confirmation, so ask for it on its own.',
    );
  let confirmed: boolean;
  if (mine[0]) {
    const content = await dialogContent(mine[0]);
    if ('refusal' in content) throw new Error(content.refusal);
    confirmed = await openDialog(content);
  } else confirmed = await fallback(items);
  keepFocusInChat();
  return confirmed;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
};

export function openDialog(content: DialogContent): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = el('dialog', '', 'assistant-review');
    dialog.setAttribute('aria-labelledby', 'assistant-review-title');
    const heading = el('h2', content.title);
    heading.id = 'assistant-review-title';
    // Focus starts on the heading, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const list = el('dl');
    for (const [label, value] of content.details) list.append(el('dt', label), el('dd', value));
    const exact = el('details');
    exact.append(el('summary', 'Technical details'), el('pre', content.exact));
    const row = el('div', '', 'row');
    const yes = el('button', content.confirm, 'button primary');
    yes.addEventListener('click', () => dialog.close('confirm'));
    const no = el('button', content.decline, 'button subtle');
    no.addEventListener('click', () => dialog.close('decline'));
    row.append(yes, no);
    // Escape closes it too, without "confirm".
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'confirm');
    });
    dialog.append(heading, el('p', content.sentence), list, exact, row);
    document.body.append(dialog);
    dialog.showModal();
  });
}

function focusConsentCard(): void {
  const cards = document.querySelectorAll<HTMLElement>('#ns-msgs .ns-consent');
  const card = cards[cards.length - 1];
  const title = card?.querySelector<HTMLElement>('.ns-consent-title');
  if (!card || !title) return;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', title.textContent ?? '');
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('#agent-app')) return;
  title.tabIndex = -1;
  title.focus();
}

function keepFocusInChat(): void {
  if (document.activeElement === document.body || document.activeElement === null)
    document.querySelector<HTMLElement>('#ns-input')?.focus();
}
