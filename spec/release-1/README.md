# release/1 and release-exchange/1

Two small formats. `release/1` says what several agents want to change and what has to hold when all of it is in.
`release-exchange/1` is how sites of different teams put one together without any of them seeing all of another.

| File                                                 | What it is                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| [`release.schema.json`](release.schema.json)         | A release: values, rules, changes. JSON Schema, draft 7.                        |
| [`repository.schema.json`](repository.schema.json)   | `contextcourt.release.json`: the same, with values read out of a repository     |
| [`exchange.schema.json`](exchange.schema.json)       | What a site answers to each of the three calls                                  |
| [`vectors.json`](vectors.json)                       | 76 releases and their right answers                                             |
| [`run.mjs`](run.mjs)                                 | Holds any checker, in any language, to those answers                            |

## A release

```json
{
  "contextcourt": "release/1",
  "values": { "keep": { "value": "120s" }, "retry": { "value": "30s" }, "queue": { "value": "10s" } },
  "rules": [{ "id": "PAY-7", "rule": "keep >= retry + queue + 10s" }],
  "changes": [
    { "id": "a", "set": { "retry": "70s" } },
    { "id": "b", "set": { "queue": "35s" } },
    { "id": "c", "set": { "keep": "100s" } }
  ]
}
```

In a repository, `each` lets one definition stand for many: `{ "each": { "region": ["eu", "us"] } }` with `payments.{region}.keep` is only a shorter way to
write a release out. It is written out before anything is checked or sealed, so a checker of `release/1` never sees it.

## The rule language

- Amounts with a unit: `30s`, `5 GiB`, `$5,000`, `12%`. Amounts of different kinds do not compare.
- Names: `checkout.retry_window`. `memory.*` stands for every value under it, inside `sum`, `min` and `max`.
- `+ - * /`, and `sum( )`, `min( )`, `max( )`.
- `>= <= > < == !=`, `in {'blue', 'green'}`, and `satisfies "^2.1.0"` for a version.
- `and`, `or`, `not`, `if … then …`, `… unless …`.

Arithmetic is exact. 0.1 + 0.2 is 0.3.

A number written like `3.10` can be an amount or a version. Where the two readings order differently, as with `3.9` and `3.10`, the rule
is `UNCHECKED`. `"unit": "version"` settles it.

## The four verdicts

| Verdict     | When                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `STOP`      | A rule in force does not hold with every change in                                                         |
| `REVIEW`    | Changes set one value to different things, or the broken rule is a reading nobody has agreed to yet        |
| `UNCHECKED` | A rule could not be read, a value it needs is not known, or no rule speaks about anything that was changed |
| `CLEAR`     | Every rule in force was worked out, and holds                                                              |

A checker may never answer `CLEAR` where the right answer is `UNCHECKED`.

## The exchange

A site offers three read-only actions through its agent bridge.

| Action                  | Answers with                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `describe_release_part` | The protocols it speaks, its team and service, and how much it shares and keeps to itself  |
| `read_release_part`     | The values, rules and changes its team marked as shared                                    |
| `consider_change`       | `agrees`, `refuses` or `ask a person`, from all its rules, those it does not share as well |

What a caller has to keep to:

- A part speaks for its own service. Leave out a value or a change to a value that belongs to another.
- A site that is down, late, on another version or contradicted makes the result `UNCHECKED`, unless what is known already
  breaks a rule.
- `consider_change` can reveal something about a rule that is not shared, to whoever asks often enough. It hides the rule's
  words. It is no secret.
- An answer is no promise. The team decides, and nothing is changed by asking.

## Try a checker against it

```bash
node spec/release-1/run.mjs npx vite-node spec/release-1/engine.ts
```

The command reads one release per line and writes one answer per line. `run.mjs` says what the answer looks like. Sixteen
of the vectors are answered by hand, in [`cases.json`](cases.json). Sixty are made up from seeds and answered by
[a reference](../../benchmarks/release/reference.ts) that tries every group and every order and shares no code with the engine.
