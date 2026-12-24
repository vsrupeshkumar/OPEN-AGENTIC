/**
 * Puts the three example team sites together, each a folder that can be served on its own:
 *
 *   node scripts/build-team-sites.mjs [where]     default: src/frontend/dist/teams
 *
 * Every folder gets its own copy of the runtime and of team-site.js. The sites share no
 * file once they are built, so each can go to a host of its own.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'src/frontend/dist');
const out = resolve(process.argv[2] ?? join(dist, 'teams'));
const shared = join(root, 'sites/shared');
const safe = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

for (const name of ['checkout', 'messages', 'payments']) {
  const from = join(root, 'sites', name);
  const to = join(out, name);
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  cpSync(join(root, 'src/frontend/public/runtime'), join(to, 'runtime'), { recursive: true });
  for (const f of ['site.css', 'site.js', 'site-actions.js']) cpSync(join(shared, f), join(to, f));
  cpSync(join(dist, 'team-site.js'), join(to, 'team-site.js'));
  const team = JSON.parse(readFileSync(join(from, 'team.json'), 'utf8'));
  writeFileSync(
    join(to, 'index.html'),
    readFileSync(join(shared, 'index.html'), 'utf8')
      .replaceAll('%TEAM%', safe(team.team))
      .replaceAll('%ABOUT%', safe(team.about)),
  );
}
console.log(`Three team sites in ${out}`);
