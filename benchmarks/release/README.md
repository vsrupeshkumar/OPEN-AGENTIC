# What the release check gets right, and how fast it is

Measured on 24 December 2026 on one 4-core cloud machine (Intel Xeon, 2.10 GHz, Node 22). Raw numbers are in the JSON files beside
this page. All releases here are made up. None comes from a real company, and no real incident has been prevented yet.

```bash
npx vite-node benchmarks/release/bench.ts            # accuracy.json, scale.json
npx vite-node benchmarks/release/policy-measure.ts   # policy-results.json
npx vite-node benchmarks/release/fleet.ts            # fleet.json
node benchmarks/release/browser.mjs                  # browser.json; its first lines say what has to be running
```

## Does it stop the right releases?

6,000 releases of 2 to 5 changes, seeds 100001 to 106000. The answers come from [`reference.ts`](reference.ts), which tries every
group and every order in plain JavaScript and shares no code with the engine.

| Asked about the whole release                  | Bad ones stopped  | Bad ones let through | Good ones stopped |
| ---------------------------------------------- | ----------------- | -------------------- | ----------------- |
| **All changes together (this engine)**         | **1,131 / 1,131** | **0**                | **0 / 4,869**     |
| Each change on its own, against the same rules | 933 / 1,131       | 198                  | 427 / 4,869       |
| Every two changes, against the same rules      | 1,123 / 1,131     | 8                    | 455 / 4,869       |

- Checks of parts also stop good releases, when a later change puts right what an earlier one broke.
- Made-up releases favour small conflicts. Only 9 of the 1,131 needed three or more changes, so the gap to checking pairs is small
  here. How often it happens in real companies is not known.
- **Any tool that evaluates the merged configuration would find the same bad releases**, given the same rules. What this engine adds
  is which changes are to blame, how to mend it, and in which order to release.

| Also held against the reference                               |               |
| ------------------------------------------------------------- | ------------- |
| Smallest groups of changes that break a rule, all found       | 1,222 / 1,222 |
| Bad releases given at least one repair                        | 1,131 / 1,131 |
| Repairs that keep every rule                                  | 3,653 / 3,653 |
| Repairs by one value found, and none smaller, where one works | 998 / 998     |
| Safe orders found, one change at a time, where there is one   | 4,857 / 4,857 |
| Releases with a safe order that the listed order would break  | 244           |

With one value unknown, 1,815 of 2,341 came back UNCHECKED. The other 526 came back CLEAR or STOP, and each of those answers holds for
every value from 0 to 400 that the missing one could have.

**A gap this found.** The first run, on seeds 1 to 6000, had one release that got no repair: four of its five changes had to wait, and
the engine looked at three at most. That was mended, and the table is from new seeds.

## How fast is it?

Milliseconds, median and 95th percentile. Every rule reads three values, and three changes break one rule only together.

| Rules   | Read the file | Check and explain | Find repairs  | Find an order | After one value changes | Replay        | Peak memory |
| ------- | ------------- | ----------------- | ------------- | ------------- | ----------------------- | ------------- | ----------- |
| 10      | 0.17 (0.51)   | 0.09 (0.16)       | 0.3 (0.74)    | 0.36 (0.7)    | 0.0044 (0.0069)         | 0.96 (1.7)    | 189 MB      |
| 100     | 1.1 (2.8)     | 0.082 (0.15)      | 0.6 (1.2)     | 0.41 (1.5)    | 0.0036 (0.0066)         | 5.4 (8.4)     | 197 MB      |
| 1,000   | 14 (20)       | 0.91 (1.3)        | 7.2 (8.7)     | 2.3 (3.3)     | 0.0065 (0.012)          | 32 (39)       | 275 MB      |
| 10,000  | 192 (228)     | 11 (15)           | 105 (110)     | 32 (43)       | 0.0082 (0.013)          | 344 (365)     | 410 MB      |
| 100,000 | 2,550 (3,050) | 220 (251)         | 1,550 (1,650) | 616 (621)     | 0.0074 (0.012)          | 4,690 (5,250) | 2,107 MB    |

The engine was measured again after a review changed it. Run in turn with the version before, on the same afternoon, it is as fast.
Peak memory includes Node and the bundler, about 180 MB. After one value changes, one rule is worked out again instead of all of them,
and the outcomes are the same as working all of them out.

In a real browser, asking three sites on three origins (20 first visits, nothing cached): **1.1 s** from the first byte of the page to the
verdict, the repairs and the owners' answers (95th percentile 1.1 s). One question to one site takes 145 ms (197 ms). All of it runs on one machine,
so a real network adds its own time.

## One rule for many regions

Measured on 29 December 2026, on a 4-core cloud machine (Intel Xeon, 2.30 GHz, Node 22). [`fleet.ts`](fleet.ts) makes 3,000 releases with one rule for 2 to 9
regions, some with an exception of their own. It works out the right answers in plain numbers, without the engine's code.

| Held against those answers                                           |                 |
| -------------------------------------------------------------------- | --------------- |
| Bad releases stopped                                                 | 2,535 / 2,535   |
| Good releases stopped                                                | 0 / 465         |
| Broken regions named                                                 | 11,861 / 11,861 |
| "The same everywhere" repairs that mend every region                 | 1,429 / 1,429   |
| The same with one second less, which must fail                       | 1,429 / 1,429   |
| Clashes a rehearsal showed that are real, with each change fine alone | 1,106 / 1,106   |

These releases all have one kind of rule, so this tests the writing out and not the rule language. That is what the first table is for.

The whole command, from starting Node to the answer, in a repository with one file for each region. Median of three, in milliseconds:

| Regions | Three branches together | Rehearse | Four old commits |
| ------- | ----------------------- | -------- | ---------------- |
| 10      | 160                     | 172      | 165              |
| 100     | 256                     | 294      | 162              |
| 500     | 795                     | 881      | 236              |
| 1,000   | 1,467                   | 1,557    | 267              |
| 2,000   | 4,057                   | 2,768    | 352              |

No real company's history was looked at. The history in the demonstration is made up.

## Does it read policy sentences?

80 sentences by a writer who had not seen the reader, sealed until the reader was finished. This is the first run
([`policy-first-run.json`](policy-first-run.json)). 60 are rules. The other 20 are vague or no rule at all, and the right answer is to ask.

| Read                                         | Right       | Asked back | Wrong |
| -------------------------------------------- | ----------- | ---------- | ----- |
| Every part of the rule                       | **58 / 80** | 12         | 10    |
| What it asks for and the amount              | **64 / 80** | 12         | 4     |
| The same, by the reader the court had before | 34 / 80     | 36         | 10    |

The weakest kind is loose paraphrase: 2 of 10 right, 6 asked about, 2 wrong. 10 wrong in 80 is why every reading is a **draft**. Until a
person agrees to it, it can ask for a look and never stop a release. The 84 sentences it was developed on
([`policy-dev.txt`](policy-dev.txt)) all read right, which says nothing about new ones.

**Changed since.** An independent reviewer then wrote sentences of their own and found some that were turned around: "Backups must not be
deleted within 30 days" was read as at most 30 days, and "Expenses under $50 do not need a receipt" as a receipt that is required. The reader
now gets the first right, asks about the second, and lists the words of a sentence it did not use. Run again on the sealed 80, every figure
above is the same ([`policy-results.json`](policy-results.json)). So **those 80 sentences did not catch the mistakes the reviewer found**, and a
second run on the same sentences is no longer a blind one. The reviewer's sentences are tests now, not a measurement.
