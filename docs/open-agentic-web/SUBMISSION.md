# ContextCourt: find the break that no single change contains

Entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

## In one sentence

When several agents each make a change that is fine on its own, ContextCourt asks every team's site, checks all the changes together, and shows
exactly which ones break something, how to mend it, and in which order to release.

## The problem

Three teams each have a coding agent. Checkout's agent lets a payment be retried for 70 seconds, not 30. Messaging's agent lets a message wait 35
seconds, not 10. Payments' agent forgets a finished payment after 100 seconds, not 120. Every change is reasonable. Every change passes its tests.
Every two of them are fine together.

With all three, a repeated payment can arrive 105 seconds after the first, five seconds after the system has forgotten it. **The customer is charged
twice.** No agent was wrong, and no team could see it, because the rule spans three repositories.

## What it does

![Three changes pass alone. Together they charge customers twice](release.png)

- **Asks each team's own website.** Three agentic sites, each with its own agents and private rules, answer through the bridge of their agent network.
- **Finds the smallest group to blame**, and shows the sum: 100 s is kept, and 115 s is needed.
- **Runs it.** A simulated payment system with those settings really does charge twice. Nothing on the screen is a stored answer.
- **Offers repairs, each checked again:** retry for 55 s, wait 20 s, or remember for 115 s. Then it asks the team that owns the value whether it could live with that. One says
  no, because of a rule only it can see.
- **Finds a safe order**, since a release can be fine at both ends and broken in the middle, and says what cannot be undone alone.
- **Reads policy sentences** into draft rules, and asks back when a sentence could mean two things.

The same engine runs from the command line, as a GitHub Action over all open pull requests, and as one file for any page.

A second case is ordinary software: one agent removes a field from an API, another updates the website, and a third program nobody mentioned still
reads it. The answer is a release in steps, worked out and tried on running code.

## Agents ask, code decides

Five agents run in the visitor's browser. The clerk talks to people, the release clerk asks the team sites, and the others help with
[single plans](COURT_GATE.md). None of them can decide a verdict. The page works it out, and the agents explain it.

UNCHECKED is never shown as a pass. If one site is down, the answer is "not checked", not "clear".

## Measured

| What                                                                              | Result           |
| --------------------------------------------------------------------------------- | ---------------- |
| Bad releases stopped, of 6,000 made up and answered by a separate reference       | 1,131 / 1,131    |
| Good releases stopped                                                             | 0 / 4,869        |
| Bad ones let through when each change is checked alone, against the same rules    | 198              |
| Repairs offered that keep every rule                                              | 3,653 / 3,653    |
| Checking 10,000 rules, with the explanation                                       | 11 ms            |
| First visit to verdict, asking three sites on three origins on one machine        | 1.1 s            |
| Policy sentences by another writer, first run: read right, asked back, read wrong | 58, 12, 10 of 80 |

[How, with the weak spots and the raw numbers](../../benchmarks/release/README.md).

## For the community

- [`release/1` and `release-exchange/1`](../../spec/release-1/README.md): two small open formats, with 76 worked cases to test a checker in any language
- `contextcourt-release.js`: the engine as one file, and `team-site.js`, which makes a team's page answer other sites
- [Three sample agentic sites](../../sites) to copy
- [A command line and a GitHub Action](RELEASE_CHECK.md)
- **One rule for hundreds of regions, a rehearsal of changes nobody has written yet, and old merges held to today's rules**: `node scripts/demo-fleet.mjs` shows all three
- [`court-gate.js`](COURT_GATE.md): holds another agentic site's irreversible actions to that site's own rules, and shows the whole of a message before it leaves

## Who it is for

Companies where several teams use coding agents on services that depend on each other. The first step is [a pilot](PILOT.md) that looks back over old merges, before anything is
blocked. [What exists already, and what this adds](RESEARCH.md).

## What was updated during the submission period

The project existed before the period opened on 11 November 2026: its first commit is dated 27 October 2026. Everything for this challenge was made in the period.
Version 0.22.0 added the agent network, the browser runtime, the court page and the bridge. Version 0.23.0 added the release check, the three team sites, the exchange, the
command line and Action for releases, the formats and the policy reader. Version 0.24.0 added one rule for many regions, the rehearsal and the look back over old merges. The [changelog](../../CHANGELOG.md) lists all of it. An earlier part of the project was entered in ContextCon
2026–27, and is described in [its own submission](../contextcon/SUBMISSION.md).

## Limits

- It checks declared values against declared rules. A rule nobody wrote down is not checked.
- The companies, sites and releases in the demonstration are made up. No company uses this yet.
- On the public demo page the three sites share one address. The address list can point to separate hosts, and the tests use three origins.
- Any tool that evaluates the merged settings finds the same broken rule. The blame, the repairs, the owners' answers and the order are what is added.

[More limits](RELEASE_CHECK.md#limits) · [How it is built](ARCHITECTURE.md) · [Requirement by requirement](COMPLIANCE.md) · [For judges](JUDGES.md)

## Built with

TypeScript, React, Vite, the Agentic Web reference runtime (Apache 2.0, by Cognizant AI Labs).
