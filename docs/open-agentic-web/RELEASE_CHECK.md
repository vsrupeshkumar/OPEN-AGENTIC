# Check a release: the manual

Several agents each make a change that passes its own checks. Together the changes break something. This holds all of them against
every team's rules at once, names the smallest group that breaks a rule, works out ways to mend it, and finds a safe order.

It uses no model. The same release always gets the same answer.

## In a repository

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC release init
```

This writes `contextcourt.release.json`. Say in it where each value stands and what has to hold:

```json
{
  "contextcourt": "release/1",
  "values": {
    "payments.retention": {
      "read": "services/payments/config.yaml#dedup.retention",
      "unit": "s",
      "owner": "Payments"
    },
    "checkout.window": {
      "read": "services/checkout/app.json#retry.window",
      "unit": "s",
      "owner": "Checkout"
    },
    "queue.delay": { "read": "deploy/queue.yaml#Deployment/queue:spec.maxDelay", "owner": "Messaging" }
  },
  "rules": [
    {
      "id": "DEDUP-1",
      "rule": "payments.retention >= checkout.window + queue.delay + 10s",
      "because": "A payment has to be remembered for as long as it can be tried again."
    }
  ]
}
```

| Command                                        | What for                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| `release check --base main`                    | This branch against `main`                                           |
| `release compose --base main a b c`            | Several branches together, before any is merged                      |
| `release explain`, `repair`, `plan`            | Every number and source; ways to mend it; the order                  |
| `release draft policy.md`                      | Rules read out of a written policy, as drafts, and what to ask about |
| `release verify --out r.json`, `replay r.json` | A result anyone can work out again                                   |

Add `--json` for a machine or `--markdown` for a comment. Exit: 0 clear, 2 stop, 3 a person has to look, 4 not checked, 1 could not run.
**4 is not a pass.**

### What it can read

| Read                                                                                   | Not read                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| JSON and YAML, by path. That covers OpenAPI, workflow files and most app configuration | YAML that is a template (Helm, Kustomize before it is built) |
| Kubernetes files with several documents, by kind and name                              | A running cluster, or anything that needs a login            |
| Any other text, by a pattern that matches exactly once                                 | Values worked out by code, or read from a database           |
| Whether something is there at all (`"as": "present"`)                                  | Whether the program really obeys the setting                 |

A value that cannot be read makes the rules that need it UNCHECKED.

Rules are taken from the base branch, so a pull request cannot loosen the rule it is held to, and the result says when one tries. Two cases
differ. While the base has no release file yet, the pull request that brings it in is held to its own rules, and answers for them if they do
not hold. And your own uncommitted work is checked with the rules as you are writing them.

A YAML number such as `3.10` could be an amount or a version, and the two compare differently. Where that matters the rule is UNCHECKED until
the value says `"unit": "version"`.

## On every pull request

```yaml
on: pull_request
permissions:
  contents: read
  pull-requests: read
jobs:
  rules:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: vsrupeshkumar/OPEN-AGENTIC@main
        with:
          release: 'true'
```

It asks GitHub which other pull requests are open, holds up to 50 of them together, and stops only for a clash that this one has a part in.

- Making a rule worse that was broken before counts as a part in it. A fault that only another pull request has does not hold this one up.
- What cannot be read about this one, or about the base, makes it "not checked", whatever the others do.
- A pull request that GitHub would not hand over is named, and the result is "not checked" (`--left-out` does the same by hand).
- Beyond 50 the result says how many were left out. Each of those has a check of its own.
- When everything holds at the end but no order of releasing keeps the rules on the way, a person has to look (3).

This repository runs it on itself.

## From a written policy

`release draft policy.md` reads lists, quotes and paragraphs. It names every table row and sentence it did not read and exits 4 when there
is one, and shows under each draft the words the rule does not use. It misreads some sentences, so read every draft before you agree to it.

## In a page or a program

`contextcourt-release.js` is one file with nothing to install. `npm run build` puts it beside the site.

```js
import { openRelease, checkRelease, repairsOf, planOrder } from './contextcourt-release.js';

const opened = openRelease(file);
if (opened.ok) {
  const { verdict, broken } = checkRelease(opened.release);
  const { repairs } = repairsOf(opened.release);
  const plan = planOrder(opened.release);
}
```

A checker in another language can be held to [76 worked answers](../../spec/release-1/README.md).

## Between websites

Each team runs a site of its own with a small agent network. The site offers three read-only actions through its bridge: what it shares, its part
of the release, and whether it could live with a value. To make one, copy [`sites/checkout`](../../sites/checkout) and change its team file.

What crosses is in [the architecture](ARCHITECTURE.md#what-crosses-between-sites). The page shows every message under "What crossed".

## Put it online

```bash
npm ci && npm run build      # src/frontend/dist, plain files, for any static host
```

The three sample sites are built to `dist/teams/`. For them to be separate websites to a browser, put each on a host of its own, then list
the addresses in `release-sites.json` beside the app. On one GitHub Pages site they share an address: the messages are the same, and the browser's
wall between them is not there.

## Limits

- It checks declared values against declared rules. A rule nobody wrote down is not checked, and a setting the program ignores is not noticed.
- One answer from a site carries at most 64 KB, which is a limit of the challenge's bridge. That is some hundreds of values.
- Conflicts are searched one rule at a time. For most rules the list of smallest groups is complete. When a search is cut short the
  result says so.
- Repairs move up to three values, or leave changes out. They are proposals. Nothing is changed in any system.
- The order assumes that a step is in effect everywhere before the next one starts.
