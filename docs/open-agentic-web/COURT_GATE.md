# Court gate: hold your site's agent to your own rules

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

**What it does not do.** It only sees actions declared `irreversible`, because those are the ones the runtime asks the
visitor to confirm. A plan for a `write` action is never held. It lets REVIEW and UNCHECKED through
to your own dialog. It runs in the visitor's browser, so it guides an agent; it is no substitute for checks on your server.
