/** A scan as one file to send to someone: no script, nothing loaded from anywhere, no names of people. */
import { clean, day, inDoubt, many, outcomeOf, short, worstFirst } from './words';
import type { RuleHistory, Scan } from './repo';

/** The first line of every report, so that one is only ever written over another. */
export const REPORT_MARK = '<!doctype html><!-- ContextCourt report -->';

const esc = (s: string) => clean(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
:root{color-scheme:light dark;--ink:#16202c;--soft:#566273;--line:#d5dbe3;--page:#fff;--stop:#a8201a;--ok:#1b6b3a}
@media(prefers-color-scheme:dark){:root{--ink:#e8edf3;--soft:#a3afbd;--line:#334050;--page:#10171f;--stop:#ff9a90;--ok:#83d6a2}}
body{margin:0;background:var(--page);color:var(--ink);font:17px/1.55 Charter,"Bitstream Charter","Sitka Text",Cambria,serif}
main{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 4rem}
h1{font-size:2.1rem;line-height:1.15;margin:0 0 .75rem;text-wrap:balance}
h2{font-size:1.3rem;margin:3rem 0 .5rem}
p{margin:.4rem 0}.soft{color:var(--soft)}
article{border-top:1px solid var(--line);padding:1.25rem 0}
blockquote{margin:0 0 .35rem;font-size:1.12rem;overflow-wrap:anywhere}
.stop{color:var(--stop);font-weight:700}.ok{color:var(--ok)}
code,td:first-child{font:.85em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.9rem;margin:.6rem 0}
th,td{text-align:left;vertical-align:top;padding:.35rem .75rem .35rem 0;border-bottom:1px solid var(--line)}
td{overflow-wrap:anywhere}td:nth-child(-n+2){white-space:nowrap}
summary{cursor:pointer}li{margin:.3rem 0;overflow-wrap:anywhere}`;

const SHOWN = 20;
function ruleHtml(r: RuleHistory): string {
  const broken = r.broken.length > 0 && !r.asks;
  const kept = r.tried > 0 && !r.broken.length;
  const rows = r.broken
    .slice(-SHOWN)
    .reverse()
    .map((b) => {
      const hit = b.hits[0]!;
      const what = hit.commit ? (hit.line ?? '') : hit.path;
      return `<tr><td>${esc(b.sha.slice(0, 9))}</td><td>${esc(day(b.at))}</td><td>${esc(short(b.title, 90))}</td><td><code>${esc(short(what, 120))}</code></td></tr>`;
    });
  return `<article>
<blockquote>${esc(r.text)}</blockquote>
<p class="soft"><code>${esc(r.where)}</code></p>
<p${broken ? ' class="stop"' : kept ? ' class="ok"' : ''}>${esc(outcomeOf(r))}</p>
${inDoubt(r) ? '<p>That is often. Ask whether the rule still holds before enforcing it.</p>' : ''}
${
  broken
    ? `<div class="wide"><table><thead><tr><th>Change</th><th>Date</th><th>Title</th><th>Where</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>${r.broken.length > SHOWN ? `<p class="soft">And ${r.broken.length - SHOWN} earlier.</p>` : ''}`
    : ''
}
</article>`;
}

export function reportHtml(s: Scan, name: string): string {
  const broken = s.rules.filter((r) => r.broken.length && !r.asks);
  const title = !s.rules.length
    ? `${name} has no written rule this can check`
    : broken.length
      ? `${name} broke ${broken.length} of the ${s.rules.length} written rules this can check`
      : `${name} kept every written rule its history can show`;
  return `${REPORT_MARK}
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(title)}</title><style>${CSS}</style></head><body><main>
<h1>${esc(title)}</h1>
<p>${esc(many(s.changes, 'landed change'))} up to <code>${esc(s.head.slice(0, 9))}</code>, held against ${esc(s.files.join(', ') || 'no instruction file')}. Each rule was tried only on what landed after it was written.</p>
${s.partial ? `<p>${esc(s.partial)}</p>` : ''}
<h2>The rules</h2>
${worstFirst(s.rules).map(ruleHtml).join('\n') || '<p>None.</p>'}
<h2>What was not checked</h2>
<p>${esc(many(s.unread.length, 'other instruction'))} in those files could not be read as a rule this can settle. They stay with a person.</p>
${
  s.unread.length
    ? `<details><summary>List them</summary><ul>${s.unread
        .slice(0, 500)
        .map((u) => `<li><code>${esc(u.where)}</code> ${esc(short(u.text, 240))}</li>`)
        .join('')}</ul></details>`
    : ''
}
<p class="soft">Made by ContextCourt from git alone. No model was asked. To make one: <code>npx github:vsrupeshkumar/OPEN-AGENTIC scan --html report.html</code></p>
</main></body></html>
`;
}
