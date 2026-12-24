// A made-up shop that holds its agent's orders to its own rules.
import { courtGate } from '../court-gate.js';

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

// This is all a site has to add.
courtGate(engine, {
  rules: () =>
    $('rules')
      .value.split('\n')
      .filter((line) => line.trim())
      .map((text) => ({ text })),
  plans: { place_order: ({ total }) => `This order of $${total} does not require approval.` },
  onRuling: (_action, ruling) => {
    const unread = ruling.unreadRules.length
      ? ` These rules cannot be read, so they protect nothing: ${ruling.unreadRules.join(', ')}.`
      : '';
    $('receipt').textContent = `The gate said ${ruling.verdict}. Receipt ${ruling.receipt}.${unread}`;
  },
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
});
