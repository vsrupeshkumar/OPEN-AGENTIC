# How it is built

```text
   Checkout's site          Messaging's site          Payments' site        each its own origin, agents, rules
        │ bridge                 │ bridge                  │ bridge         read-only, asked by postMessage
        └────────────┬───────────┴─────────────┬──────────┘
                     ▼                         ▼
        release-exchange/1          "could you live with 20s?"
                     │                         ▲
                     ▼                         │
     ┌─────────── the release engine (code, no model) ───────────┐
     │ check → smallest conflict → repairs → each checked again → order │
     └───────┬───────────────┬─────────────────┬────────────────┘
             ▼               ▼                 ▼
        the page        the agents        command line, GitHub Action, library
```

## The parts

| Part                 | Where                                                                  | What it does                                                                |
| -------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Engine               | [`src/release`](../../src/release)                                     | Reads a release, checks it, explains, mends, orders, seals. Exact fractions |
| Exchange             | [`exchange.ts`](../../src/release/exchange.ts)                         | Puts one release together from several sites                                |
| Agent network        | [`context_court.hocon`](../../src/frontend/public/context_court.hocon) | Five agents. The release clerk asks the team sites and explains the answer  |
| Runtime              | [`runtime/`](../../src/frontend/public/runtime)                        | The challenge's reference runtime, copied unchanged                         |
| Team sites           | [`sites/`](../../sites)                                                | Three agentic sites, with their own networks and private rules              |
| Command line, Action | [`src/release-cli`](../../src/release-cli)                             | The same engine over Git branches                                           |
| Policy reader        | [`policy.ts`](../../src/release/policy.ts)                             | Sentences into draft rules, by fixed rules                                  |

## Who decides what

- **Code** decides every verdict, conflict, repair and order.
- **Agents** find the right question, ask other sites and explain. They cannot set a verdict: the action returns it, and the page works it out apart from them.
- **People** agree to a rule before it can stop anything, and decide on every change. A policy sentence read as a rule stays a draft until then.

## How a conflict is found

1. Apply every change. Work out every rule that reads a changed value, as true, false or not known.
2. For a broken rule that is a plain sum, each change adds or takes a fixed amount. Sorting those gives the smallest group directly.
3. For any other rule, groups are tried from the smallest up, within a budget. If the budget runs out, the result says it is not known to be the smallest.
4. Repairs are looked for where a rule flips from broken to kept. Each is applied to a copy, and the whole check runs again.
5. The order search steps through states and keeps every rule in each one. If none works it splits changes in parts, which is how a
   compatibility period comes out.

## What crosses between sites

| Crosses                                                | Stays                                                 |
| ------------------------------------------------------ | ----------------------------------------------------- |
| Values, rules and changes that a team marked as shared | Everything else. The site says how many it keeps back |
| A question: "could you live with this value?"          | The rules behind the answer, unless they are shared   |
| An answer: agrees, refuses, or ask a person            |                                                       |

This is not secrecy. Someone who asks often enough can work out where a private limit lies. A site that is down, late or contradicts itself makes the
result UNCHECKED.

## What protects it

- A site's part speaks for its own service only. It cannot set another team's value.
- Everything from another site is checked against a strict shape, held to size limits and shown as text.
- Rules come from the base branch, not from the pull request being checked.
- Names of branches and text from pull requests are never put into a script.
- A result is sealed with a receipt: a hash over the release and the answer. Anyone can work it out again. It shows that a result was not
  altered. It does not show who made it.
