# Office hours: is this a company?

The hard questions an investor would ask, answered with what is known on 24 December 2026. Guesses are marked as guesses.

## Who needs it, and how badly?

Someone who maintains a repository where coding agents open many pull requests, and who has already written the rules down.

What we know: Microsoft's Aspire project put "Don't update files under `*/api/*.cs`" in its agent's instructions. 32 later agent
pull requests changed such files, and a maintainer objected on 18 of them. They were repeating by hand a rule they had already written.

What we do not know: whether they would install anything to stop it. **Nobody outside this project has been asked.** That is the
largest hole in this plan, and no code fills it.

## What do they do today?

- Say it again in review. It costs a person's time, once per pull request.
- Write a CI script or a CODEOWNERS entry for each rule. It works, and it is the real rival. It also means every rule lives in two places.
- Pay for an AI reviewer that reads instruction files. [Qodo](https://www.qodo.ai/blog/how-qodo-builds-the-wisdom-to-govern-part-2-the-rules-lifecycle-system/)
  imports AGENTS.md and similar files as rules, scopes them by folder, and mines more from past reviews. It is well ahead on breadth.

## What is the smallest thing worth using?

One command, no account, on a repository they already have:

```bash
npx github:vsrupeshkumar/OPEN-AGENTIC scan
```

It answers something they cannot easily see today: **which of our written rules do changes break, and when?** A rule that is always kept needs nothing.
A rule that is broken now and then is worth enforcing. A rule that is broken constantly is probably wrong. If the answer is
interesting, `init` holds the next change to the same rules, with no second copy of them: Claude Code as it works, and everyone's pull requests after.

## Why this and not an AI reviewer?

|                          | ContextCourt                    | An AI reviewer                   |
| ------------------------ | ------------------------------- | -------------------------------- |
| Same change, same answer | Always                          | Not promised                     |
| Cost of a check          | None: no model is asked         | Paid per seat or per review      |
| Where the code goes      | Nowhere: it runs in your own CI | To a service, unless self-hosted |
| What it can check        | **Ten kinds of rule only**      | Almost anything you can write    |

The last row is the price of the other three. It sits beside a reviewer; it does not replace one.

## Where would money come from? (a guess)

The scan and the Action stay free: that is how it spreads. A team with many repositories would pay for what one
repository cannot give: one shared record of decisions that every agent asks, who changed a rule and which past work that broke,
and a trail an auditor can replay. That part exists already, on Meko (`scan --record`, `check`, `change`, `audit`). Nobody has offered to pay for it.

## What could kill it?

1. **Too few rules can be read.** We have now [counted](../benchmarks/rulefiles/README.md), on 2,956 real repositories it was not tuned on. It reads
   about **one order in a hundred**. Our own bar said that under one in ten the idea is too narrow, so it failed that bar. On the other side, about one
   repository in five has at least one rule it can hold, up from one in twenty-five before we widened it. So this is a tool for a few hard
   rules, not for a whole instruction file, and should be sold as that.
2. **GitHub or the agents build it in.** Likely, for one repository. A record shared across tools is harder for any one of them to own.
3. **Stops that are wrong.** A rule can be out of date. So the scan comes first, the Action has a report-only mode, and a person decides.

## The next two weeks

| Do                                                                          | It worked if                                                       |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Ask ten maintainers with an AGENTS.md to run the scan and send what it said | Five run it, and three learn something they did not know           |
| Ask those three to turn the Action on in `report` mode                      | Two still have it on after a week                                  |
| Count what share of their written rules it could read                       | Over one in five. Under one in ten, the idea is too narrow         |
| **Done on public files instead:** about one in a hundred                    | **It did not.** See [the count](../benchmarks/rulefiles/README.md) |

These bars are ours, set before asking anyone. If the first row fails, stop building and find out why.
