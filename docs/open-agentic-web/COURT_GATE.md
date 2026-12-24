# Court gate: rules, border and journal for your site's agents

One file for any site built on the Agentic Web reference runtime. Before the visitor is asked to confirm an action, the
gate holds it against rules you wrote. On a STOP nothing runs, and the agent is told why with your rule quoted.

**See it work:** `demo/shop.html` on the published site, or `npm run preview` and `http://localhost:4173/demo/shop.html`. It
is a made-up shop with rules you can change. Its [code](../../src/frontend/public/demo/shop.js) is short enough to copy.

1. Copy `court-gate.js` from the published site into yours.
2. After `boot`, and after you set your own confirmation dialog if you have one:

```js
import { courtGate, holdAgainst } from './court-gate.js';

courtGate(engine, {
  rules: [{ id: 'SPEND-1', text: 'Orders over $100 require approval from finance.' }],
  // What each action would do, as a plain statement made from its arguments.
  plans: { place_order: (args) => `This order of $${args.total} does not require approval.` },
  onRuling: (action, ruling) => console.log(action, ruling.verdict, ruling.say),
});
```

3. Test your wording: `await holdAgainst(rules, 'This order of $250 does not require approval.')` should give `STOP`. If
   `unreadRules` names a rule, the engine cannot read it and it protects nothing. Reword it.

## Check what your agents tell other sites

The reference runtime's consent card shows the first 140 characters of a message to another site, and after "Always allow"
it shows no card for that site again. On 24 December 2026 we read the public files of 215 sites linked from the challenge
repository: 194 served that card in `runtime/ui.js`, and 193 of them served the matching "Always allow" code.

```js
import { borderCheck } from './court-gate.js';

// After boot. `keep` is optional: texts that must not leave your site.
borderCheck(engine, { keep: () => myPrivateRules });
```

![The whole message to another site, with an email address and a phone number marked](message.png)

The card then shows the whole message and marks email addresses, phone, card and bank account numbers, keys, invisible
characters, and six or more words in a row of a text you keep. "Always allow" comes to mean "while nothing private is in the
message". It matches patterns, so it misses what has no pattern, such as a name or an illness. An unmarked message is not a safe one.

It reads the message, not what the runtime sends beside it. The card says so when there may be more: the private fields
(`sly_data`) your network allows, and the other arguments of a call to an MCP tool service. "Always allow" is not remembered
for a tool service. On the 952 sample questions those sites publish it marked 6, and all 6 held an email address or a phone number.

## Keep a journal, and try a rule on it

```js
import { Journal } from './court-gate.js';

const journal = new Journal('my shop');
courtGate(engine, { rules, plans, journal });
borderCheck(engine, { journal });
journal.link('https://vsrupeshkumar.github.io/OPEN-AGENTIC/'); // or save JSON.stringify(journal.read())
```

![A tried rule would have stopped three of eight orders, two of which a person had agreed to](try-a-rule.png)

The court shows which of those actions a new rule would have stopped, and which of them a person had agreed to. An action
keeps its plan, the rules and a receipt, which the court works out again. A message keeps its address, its length and the
kinds of private thing in it, never its words. The receipt proves the ruling, not who agreed: an answer is only as good as whoever kept the journal. It holds the newest 300 entries, in memory: saving it is up to you.

**Replace a limit, do not add a second one.** Two different limits for the same thing contradict each other, so the engine
asks a person instead of stopping. The court warns when a tried rule would do that.

## What the gate does not do

It only sees actions declared `irreversible`, because those are the ones the runtime asks the
visitor to confirm. A plan for a `write` action is never held. It lets REVIEW and UNCHECKED through
to your own dialog. It runs in the visitor's browser, so it guides an agent; it is no substitute for checks on your server.
