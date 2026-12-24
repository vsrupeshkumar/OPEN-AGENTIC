# Requirement by requirement

Against the [challenge page](https://cognizant-agenticweb.devpost.com/), as read on 24 December 2026, and the specification it links. "Checked" says how it was checked. What only the entrant can do is open.

| Requirement                                              | State | Where, and how it was checked                                                                                    |
| -------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------- |
| Public site                                              | Open  | The build and the workflow are ready. The entrant has to turn on Pages                                           |
| Public `.json` that describes the agent network          | Met   | `context_court.network.json`, linked from `agent-manifest.json`. The challenge's checker passes                  |
| Runtime that runs the network in the browser             | Met   | The reference runtime, unchanged. The checker passes                                                             |
| Interface for people or agents                           | Met   | The court and release pages, and a bridge for agents. Browser tests                                              |
| Choose the model and key (optional)                      | Met   | In the runtime's settings. The checker saw the key go only to the model router                                   |
| Network interacts with the website                       | Met   | Nine site actions, among them checking a release                                                                 |
| Interacts with other agentic sites (optional)            | Met   | Asks three team sites on origins of their own, and a partner's site after the visitor agrees. Browser tests      |
| Can be called by other agentic sites (optional)          | Met   | The bridge shares read-only actions. Browser tests                                                               |
| Text description                                         | Met   | [SUBMISSION.md](SUBMISSION.md)                                                                                   |
| Screenshots                                              | Met   | In this folder                                                                                                   |
| Video under 2 minutes, own voice, public on YouTube      | Open  | [Script](DEMO_SCRIPT.md). It must be the entrant explaining, not a made-up voice                                 |
| No third-party marks or music in the video               | Open  | Record only these pages                                                                                          |
| Otari account email and a problem met, if Otari is used  | Open  | Only the entrant can say                                                                                         |
| What changed in the submission period                    | Met   | [SUBMISSION.md](SUBMISSION.md#what-was-updated-during-the-submission-period)                                     |

The challenge's own checker, `check_site.mjs`, was run with `--local-site` on the app and the three team sites. All four pass. It skipped the request to a
real model, because there was no key. **No real model has been run here.** The agent flow is tested with a scripted stand-in for the model.

What is simulated is listed for [judges](JUDGES.md#what-is-real-and-what-is-made-up).
