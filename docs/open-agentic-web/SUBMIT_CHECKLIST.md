# What only the entrant can do

1. **Publish.** Merge to `main`. In the repository's Settings, set Pages to "GitHub Actions" and add the variable
   `PAGES_DEMO` with the value `on`. The site is then at `https://vsrupeshkumar.github.io/OPEN-AGENTIC/`.
2. **Check the published site** with the challenge's own checker, ideally with an Otari key so that a real model runs:
   `node conformance/check_site.mjs https://vsrupeshkumar.github.io/OPEN-AGENTIC/`
3. **Give the team sites addresses of their own**, if you can. On one Pages site they share an address with the app. Put each folder of `dist/teams/`
   on a free static host, and list the three addresses in `src/frontend/public/release-sites.json`.
4. **Record the video**: under 2 minutes, public on YouTube, your own voice, no music and no other company's marks.
5. **On Devpost**: the text of [SUBMISSION.md](SUBMISSION.md), the [screenshots](.), the video link and the site link.
   If you used Otari, add your Otari account email and a sentence or two on a problem you had with it.

The script for the video, second by second, and the list of screenshots are in [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
