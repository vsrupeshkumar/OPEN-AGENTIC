# The video: 110 seconds

Under two minutes, in your own words and voice. Have the page open at **Check a release** and the browser at 1440 × 900 with nothing else on the screen.

| Time    | On screen                                                           | What to say, roughly                                                                                                                     |
| ------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 0–10    | The three teams' cards, each change                                 | Three teams, three coding agents. Each made one sensible change. Each passes every check                                                 |
| 10–25   | **Every combination**: seven clear, one stop                        | Any two are fine as well. All three together are not, and no team could see it                                                           |
| 25–40   | The run, stepped with the button to 105 s                           | This is a simulated payment system with those settings. At 105 seconds the payment comes again, it has been forgotten, and the customer pays twice |
| 40–55   | The headline and the sum                                            | It keeps payments for 100 seconds and needs 115. It takes all three changes, no fewer. Code worked this out, not a model                  |
| 55–70   | **Ways to fix it**, then **Try it** on the first                    | Three ways to mend it, each checked again                                                                                                |
| 70–85   | The third repair, then **Engineering**, **What crossed**            | Each team has an agentic site of its own. We asked them. Payments says no, from a rule it does not show. This is all that crossed         |
| 85–100  | **Which goes first**, then the terminal with `release compose`     | Sometimes both ends are fine and the middle is not, so it finds the order. The same check runs on every pull request                     |
| 100–110 | The table in the benchmark page                                     | 6,000 made-up releases: every bad one stopped, no good one stopped. It is open source, with a format others can use                        |

## Before you record

- Build and start it as in [the guide for judges](JUDGES.md#on-your-machine). Click through once, so that everything is loaded.
- For the terminal, have this ready in a repository with three branches: `npx github:vsrupeshkumar/OPEN-AGENTIC release compose --base main a b c`
- If the public site is slow, record the same steps on your machine. It needs no network and no key. Say so if anyone asks.
- To show the agents, use a key and record that part first, since a model takes its time. If there is no time, leave it out. Do not show the settings with a key in them.

## Screenshots to hand in

- [x] `release.png`: the verdict and the three teams
- [x] `release-fixes.png`: the repairs, with the owners' answers
- [x] `release-crossed.png`: what crossed between the sites
- [x] `court.png`: a single plan, ruled on
