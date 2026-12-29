# A pilot at a company like Cognizant

A proposal. No company has used this yet.

**The question for the pilot:** how often do changes that passed every check clash with each other, and does finding that before the merge
save more time than keeping the rules costs?

## Who it suits

A group of 3 to 6 teams whose services depend on each other's settings, with coding agents opening pull requests in at least two of them. One person
who knows the shared rules, and one who can add a GitHub workflow.

## Four steps

| Step              | What happens                                                              | Go on when                                     |
| ----------------- | ------------------------------------------------------------------------- | ---------------------------------------------- |
| 1. Look back      | Write 10 to 20 rules from past incidents. Run `release history`           | At least one past clash is found, or stop here |
| 2. Watch          | `mode: report`. It writes its answer and blocks nothing                   | Teams agree with 9 of 10 stops                 |
| 3. Block          | `mode: block` for the rules with an owner                                 | No one has to go around it                     |
| 4. Join the teams | Each team's part comes from its own site, so rules stay with their owners | Another group asks for it                      |

`release history` gives the first answer in minutes: which past merges those rules would have stopped, and how long each took to put right. `release rehearse`
then shows which rules have the least room, so the pilot starts with those.

## What it needs

- **Integration:** a rules file, a workflow of about 15 lines, read access to code and to the list of pull requests.
- **Infrastructure:** none of its own. It runs in the build you have, and pages are plain files.
- **Data:** nothing leaves the build. No model is called, unless someone talks to the agents, who use the visitor's own key.
- **Upkeep:** each rule needs an owner. A rule written once covers every region. A rule nobody keeps up will stop good work, and that is the main cost.

## What to measure

| Measure                                             | How                                       |
| --------------------------------------------------- | ----------------------------------------- |
| Clashes found that every other check had passed     | STOP results, each confirmed by the owner |
| Stops that were wrong                               | Marked by the team                        |
| Share of changed values that some rule speaks about | `outside` in the JSON result              |
| Hours to settle a clash, before and after           | The team's own incident and review times  |
| Hours spent on rules                                | A note in each rule change                |

## Is it worth it?

The page has a calculator at the end of the three-site release. Every number you put in is your own guess. The only measured number in it is the time the
check takes. It can come out below nought, when keeping the rules costs more than it saves.

## What could end it

- Few of the settings that matter are declared anywhere. Then there is nothing to read.
- Teams share one repository with good end-to-end tests. Those may find the same clashes.
- Nobody owns the rules.
