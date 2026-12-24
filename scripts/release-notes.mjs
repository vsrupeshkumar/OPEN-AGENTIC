#!/usr/bin/env node
/**
 * Release notes from CHANGELOG.md.
 *
 *   node scripts/release-notes.mjs v0.9.0          print the notes for v0.9.0
 *   node scripts/release-notes.mjs --check v0.9.0  fail unless the tag, package.json,
 *                                                  package-lock.json and the newest
 *                                                  CHANGELOG section all agree
 *
 * Used by .github/workflows/release.yml; tested in tests/unit/release.test.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Every `## [x.y.z] - yyyy-mm-dd` section, newest first, with its body. */
export function parseChangelog(text) {
  const heads = [...text.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$/gm)];
  return heads.map((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < heads.length ? heads[i + 1].index : text.search(/^\[\d+\.\d+\.\d+\]: /m);
    return { version: m[1], date: m[2], body: text.slice(start, end < 0 ? undefined : end).trim() };
  });
}

export function compareSemver(a, b) {
  const pa = a.match(SEMVER).slice(1).map(Number);
  const pb = b.match(SEMVER).slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

export function notesFor(text, tag, repoUrl) {
  const version = tag.replace(/^v/, '');
  const section = parseChangelog(text).find((s) => s.version === version);
  if (!section) throw new Error(`CHANGELOG.md has no section for ${version}`);
  const link = text.match(new RegExp(`^\\[${version.replace(/\./g, '\\.')}\\]: (.+)$`, 'm'))?.[1];
  return [
    section.body,
    '',
    `Released ${section.date}.${link ? ` Full diff: ${link}` : ''}`,
    `Try it: ${repoUrl}#judge-it-in-3-minutes`,
  ].join('\n');
}

export function checkRelease(tag, { changelog, pkg, lock }) {
  const problems = [];
  const version = tag.replace(/^v/, '');
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) problems.push(`tag ${tag} is not vX.Y.Z`);
  if (pkg.version !== version) problems.push(`package.json is ${pkg.version}, tag is ${tag}`);
  if (lock.version !== version || lock.packages?.['']?.version !== version)
    problems.push(`package-lock.json is ${lock.version}, tag is ${tag}`);
  const newest = parseChangelog(changelog)[0];
  if (!newest) problems.push('CHANGELOG.md has no release sections');
  else if (newest.version !== version) problems.push(`newest CHANGELOG section is ${newest.version}, tag is ${tag}`);
  return problems;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const check = args[0] === '--check';
  const tag = check ? args[1] : args[0];
  if (!tag) {
    console.error('usage: release-notes.mjs [--check] vX.Y.Z');
    process.exit(2);
  }
  const read = (f) => readFileSync(join(ROOT, f), 'utf8');
  const changelog = read('CHANGELOG.md');
  const pkg = JSON.parse(read('package.json'));
  if (check) {
    const problems = checkRelease(tag, { changelog, pkg, lock: JSON.parse(read('package-lock.json')) });
    if (problems.length) {
      for (const p of problems) console.error(`release check: ${p}`);
      process.exit(1);
    }
    console.log(`release check: ${tag} ok`);
  } else {
    const repo = 'https://github.com/vsrupeshkumar/OPEN-AGENTIC';
    process.stdout.write(notesFor(changelog, tag, repo) + '\n');
  }
}
