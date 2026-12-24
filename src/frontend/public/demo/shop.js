// A made-up shop that holds its agent's orders to its own rules.
import { Journal, borderCheck, courtGate } from '../court-gate.js';

const $ = (id) => document.getElementById(id);

// The shop's own confirmation. On a site with the Agentic Web runtime, `engine` is
// what boot() returns, and the runtime calls onActionConfirm for the agent.
const engine = {
  onActionConfirm: ([item]) =>
    new Promise((resolve) => {
      const dialog = $('ask');
      $('ask-what').textContent = `The agent wants to spend $${item.arguments.total}.`;
      dialog.returnValue = 'no';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
      dialog.showModal();
    }),
};

const journal = new Journal('the made-up shop');

// This is all a site has to add to hold its agent's orders to its rules.
courtGate(engine, {
  rules: () =>
    $('rules')
      .value.split('\n')
      .filter((line) => line.trim())
      .map((text) => ({ text })),
  plans: { place_order: ({ total }) => `This order of $${total} does not require approval.` },
  journal,
  onRuling: (_action, ruling) => {
    const unread = ruling.unreadRules.length
      ? ` These rules cannot be read, so they protect nothing: ${ruling.unreadRules.join(', ')}.`
      : '';
    $('receipt').textContent = `The gate said ${ruling.verdict}. Receipt ${ruling.receipt}.${unread}`;
  },
});

// The card the runtime shows before an agent contacts another site, drawn the way the runtime draws it.
const askToSend = ({ peerLabel, requestText }) =>
  new Promise((resolve) => {
    const card = document.createElement('div');
    card.className = 'ns-consent';
    const title = document.createElement('div');
    title.className = 'ns-consent-title';
    title.textContent = `Contact ${peerLabel} on your behalf?`;
    const message = document.createElement('div');
    message.className = 'ns-consent-req';
    message.textContent = `“${requestText.slice(0, 140)}”`;
    const actions = document.createElement('div');
    actions.className = 'ns-consent-actions';
    for (const [label, answer] of [
      ['Allow', 'allow'],
      ['Always allow', 'always'],
      ['Decline', 'decline'],
    ]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.addEventListener('click', () => {
        card.remove();
        resolve(answer);
      });
      actions.append(button);
    }
    card.append(title, message, actions);
    $('chat').replaceChildren(card);
  });
const plain = { onConsent: askToSend };
const checked = { onConsent: askToSend };

// And this is all it adds to have every message to another site checked.
borderCheck(checked, { journal });

function showJournal() {
  const { entries } = journal.read();
  if (!entries.length) return;
  $('kept').textContent =
    `${entries.length} on record. An order keeps its plan, the rules and the receipt. A message keeps where it went and what kind of private thing was in it, never its words.`;
  const link = journal.link(new URL('../', location.href).href);
  $('open-journal').hidden = !link;
  if (link) $('open-journal').href = link;
  $('save').querySelector('button').disabled = false;
}

$('send').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('sent').textContent = '';
  const checking = e.submitter.value === 'checked';
  const answer = await (checking ? checked : plain).onConsent({
    peerLabel: 'Made-up Couriers',
    peerOrigin: 'couriers.example',
    requestText: $('message').value.trim(),
  });
  $('sent').textContent =
    answer === 'decline'
      ? 'Nothing was sent.'
      : 'You agreed. On a real site the whole message would now go out. Here nothing was sent.';
  showJournal();
});

$('save').addEventListener('submit', (e) => {
  e.preventDefault();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(journal.read(), null, 2)], { type: 'application/json' }),
  );
  a.download = 'journal.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('order').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('result').textContent = '';
  $('receipt').textContent = '';
  const total = Number($('total').value);
  try {
    const yes = await engine.onActionConfirm([{ action: 'place_order', arguments: { total } }]);
    $('result').textContent = yes
      ? `You agreed to the $${total} order. Nothing was bought: this shop is made up.`
      : 'You said no, so nothing was ordered.';
  } catch (stopped) {
    $('result').textContent = `Refused before you were asked. ${stopped.message}`;
  }
  showJournal();
});
