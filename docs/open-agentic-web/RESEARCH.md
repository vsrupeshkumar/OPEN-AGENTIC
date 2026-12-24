# What exists already, and what this adds

Read in December 2026. This rests on public documentation and papers. It is not a hands-on test of each product.

| Tool                                                                                                                                                                                           | What it does well                                                                                                       | What it leaves open                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [Conftest, on Open Policy Agent](https://conftest.dev/options)                                                                                                                                 | Rules over configuration files. `--combine` puts several files into one input, so a rule can compare values across them | It says a policy failed. Which changes did it, how to mend it and in which order is up to you                           |
| [Cedar analysis](https://aws.amazon.com/blogs/opensource/introducing-cedar-analysis-open-source-tools-for-verifying-authorization-policies)                                                    | Proves properties of access policies with a solver, such as whether a change grants something new                       | It is about who may do what, not amounts spread over services                                                           |
| [GitHub merge queue](https://docs.github.com/en/enterprise-server@3.20/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) | Tests a pull request together with those ahead of it in the queue                                                       | One branch of one repository, and only what the tests cover                                                             |
| [Pact `can-i-deploy`](https://docs.pact.io/can_i_deploy)                                                                                                                                       | Says whether versions of services that were tested against each other may go out together                               | Pairs of consumer and provider, and what their contracts cover                                                          |
| [Argo CD sync waves](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/)                                                                                                          | Releases in an order, and waits for each wave to be healthy                                                             | A person writes the order                                                                                               |
| [Neuro SAN](https://www.cognizant.com/us/en/ai-lab/neuro-san)                                                                                                                                  | Builds and runs networks of agents                                                                                      | It coordinates the agents. Whether their results fit together is another question, and this answers it from the outside |

Coding agents such as Claude Code, Copilot, Codex and Cursor make the changes. They are where the work comes from, and none of them sees what another team's agent
is about to merge in another repository.

## Is the problem real?

- A study of 16 widely used cloud and datacenter projects found [521 dependencies between settings, 97 of them between separate components](https://tianyin.github.io/pub/cdep.pdf).
- A study of real misconfigurations lists [errors between components](https://arxiv.org/abs/2412.11121) as one of four root causes.
- Research on merges that Git accepts and that break behaviour: tests written for the purpose found [9 of 28 such conflicts](https://arxiv.org/abs/2310.02395).

What was not found is a count of how often three or more changes by different agents clash in practice. The [pilot](PILOT.md) is there to measure it.

## What is new here

Each part has been done before. Smallest conflicts, repair and safe update orders are all known research. We did not find them put together for this:

1. The conflict spans changes by different agents, on different websites, and no single team can see it.
2. The answer names the smallest group, checked repairs and a safe order.
3. The team that owns a value is asked whether it could live with the repair, and answers from rules it does not show.

This is our reading of what is public. It is not a claim to be the first.
