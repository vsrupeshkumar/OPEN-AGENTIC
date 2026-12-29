# For judges: try it

## Two minutes, no key

1. Open the site and choose **Check a release**. The page asks three sample sites and gives its verdict.
2. Under **Every combination**, seven of eight are clear. Only all three together stop.
3. In **Ways to fix it**, read the third: the payments site says no, for a reason of its own. Choose **Try it** on the first. The verdict turns.
4. Move a value by hand with the sliders. The verdict, the sum and the run follow.
5. Choose **Engineering**, then **What crossed**: every message between the sites, whole.

Other releases are one click away: **Which goes first** and **A field removed**. **Your own release** takes a file, or a rule in words.

## One minute in a terminal, no key

```bash
git clone https://github.com/vsrupeshkumar/OPEN-AGENTIC && cd OPEN-AGENTIC
node scripts/demo-fleet.mjs
```

Nothing to install but Node and Git. It makes a repository for a company with 40 regions and one rule for all of them, then:

1. **Rehearses**: shows where teams can clash before anybody has written a change.
2. **Looks back**: finds the old merge where two good branches met, and how long it took to put right.
3. **Checks three agents' branches**: each passes alone, together they break 36 of 40 regions, and one amount mends them all.

Try `node scripts/demo-fleet.mjs 1000`.

## With your own key: the agents

1. Open **Ask the court** and choose a model under **Settings**. The key stays in your browser.
2. Ask: _Do the changes of the three teams fit together?_
3. The clerk hands over to the release clerk, which asks the three sites and explains the answer.
4. Then ask what could go wrong later: _Payments keeps 120s, checkout retries for 40s, a message waits 20s. Keep must be at least retry plus wait plus 10s. Which teams could break that together?_

## On your machine

```bash
git clone https://github.com/vsrupeshkumar/OPEN-AGENTIC && cd OPEN-AGENTIC
npm ci && npm run build
node scripts/serve-teams.mjs &     # three sites, on three origins of their own
npm run preview                    # http://localhost:4173/#/app/release
```

On your machine, as on the public page, the app first uses the copies of the sites beside it. To use the three origins, put their addresses, `http://localhost:4181/`, `4182` and
`4183`, in `src/frontend/dist/release-sites.json`.

```bash
npm test                                    # unit tests
npx playwright test                         # browser tests, on three origins
npx vite-node benchmarks/release/bench.ts   # the measurements again
```

## What is real and what is made up

| Real, worked out as you watch                                | Made up                                             |
| ------------------------------------------------------------ | --------------------------------------------------- |
| Every verdict, sum, repair and order                         | The three teams, their settings and rules           |
| The messages between the sites, over the challenge's bridge  | The payments in the run: a simulation with a clock  |
| The agents, with your key and model                          |                                                     |

Without a key, the page asks the sites by itself, in code. No agent takes part, and the page does not say one did.
