# ContextCourt: the court agents ask before they act

Entry for the [Open Agentic Web Challenge](https://agentic-web-challenge.devpost.com/).

## In one sentence

An open agentic site that any person or any other site's agent can ask, "does this plan break something that was already
decided?", and that answers with both sides quoted and a receipt that can be checked.

## The problem

Agents are starting to act for people: they pay, refund, change limits and merge code. They act on instructions and never
see the decision someone made last month. A second language model asked to check the first can be talked round, and it
cannot show its working.

## What it does

- **Rules on a plan.** STOP, REVIEW, CLEAR or UNCHECKED, with the plan's words beside the decision's words. UNCHECKED is
  never called a pass.
- **Offers a way through.** When it stops a plan, it puts the decision's own words in, checks the result, and shows that.
- **Shows what a change would turn.** Withdraw or replace a decision and it names the past rulings that no longer hold.
- **Rules by your own rules.** Paste up to 40, one per line. The page names any it cannot read, so none protects you only in
  appearance.
- **Sends a ruling that checks itself.** A link carries the plan and the rules. The browser that opens it works the ruling out
  again and says whether it comes to the same receipt.
- **Shows what agents tell other sites.** The usual consent card stops at 140 characters. Here the visitor sees the whole
  message, with addresses, numbers and keys marked, and "Always allow" stops applying when something private turns up.
- **Tries a rule on what already happened.** Open a journal of what agents did, write a rule, and see which actions it would
  have stopped, and which of those a person had agreed to.
- **Answers other sites.** Another site's agent can send a plan and _its own_ rules, and get a ruling back.

## What is different: agents read, code rules

Three agents run in the visitor's browser: a **clerk** who talks to people, a **drafting clerk** who puts a loose plan in
plain sentences, and a **registrar** who changes the record. None of them can decide a verdict.

A model's wording also cannot pass or stop anything. STOP and CLEAR rest only on words the visitor, or the calling site,
wrote. The page compares the plan an agent hands in with what the visitor really typed. If they differ, the most that
wording can do is ask for a person. If they match, the visitor's whole message is ruled on, so an agent cannot leave out
the sentence that conflicts. All 16 combinations are [tested](../../tests/unit/agentic-court.test.ts).

## How it meets the requirements

| Requirement                  | Where                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Public agent network `.json` | `context_court.network.json`, built from [`context_court.hocon`](../../src/frontend/public/context_court.hocon) |
| Runtime in the browser       | [`runtime/`](../../src/frontend/public/runtime), the challenge's reference runtime, copied unchanged            |
| Interface for people         | `#/app/court`: chat, docket and record. Ruling by hand needs no key                                             |
| Interface for agents         | `agent-manifest.json` and the [bridge](../../src/agentic/bridgeActions.ts), which shares two reads              |
| Choose the model and key     | Settings under the chat, in the runtime. The default router is Otari                                            |
| Interacts with the website   | [Seven site actions](../../src/agentic/siteActions.ts) on the same docket and record the visitor uses           |
| Calls another agentic site   | [Already Decided](https://muratbhh222-hub.github.io/already-decided/), after the visitor agrees                 |
| Asks before anything final   | Changing the record opens a dialog that names the past rulings it would turn                                    |

## The gap we found

We read the public files of 215 agentic sites linked from the challenge repository on 24 December 2026. 194 served a consent
card that cuts an agent's message at 140 characters, and 193 served code that shows no further card after "Always allow". An
agent could put a visitor's address in character 200 and the visitor would agree without seeing it. One call,
`borderCheck(engine)`, shows the whole message on any site with that card. [How it works, and what it misses](COURT_GATE.md).

## A tool for other sites

[`court-gate.js`](../../src/agentic/gate.ts) is one file, served beside the page. Any site on the reference runtime can copy
it and hold its irreversible actions to its own rules before the visitor is asked. It uses no model and no server, and it
can only refuse: it never confirms. [How to use it](COURT_GATE.md), and a made-up shop that uses it at `demo/shop.html`.

## What was updated during the submission period

The project existed before the period opened on 11 November 2026. The first commit is dated 27 October 2026, and versions
0.1.0 and 0.2.0 came before. Everything after that is in the [changelog](../../CHANGELOG.md), from 0.3.0 (3 December) on.
For this challenge, 0.22.0 added the agent network, the browser runtime, the court page, the bridge, the partner call and
the gate. The same engine was also entered in ContextCon 2026–27; that entry is a different part of the project, described
in [its own submission](../contextcon/SUBMISSION.md).

## Limits

- The engine reads statements, not every way of putting things. On 40 conflicts in natural wording it stopped
  22 and marked the rest for a person or as unchecked. It stopped none of the 120 harmless plans.
- It does not understand exceptions such as "unless the customer is a member", so a rule with one can stop too much.
- The sample record is a made-up payments team. Your changes to it stay in your browser.
- A caller's rules are taken at their word: the court checks the plan, not who wrote the rules.

## Built with

TypeScript, React, Vite, the Agentic Web reference runtime (Apache 2.0, by Cognizant AI Labs).
