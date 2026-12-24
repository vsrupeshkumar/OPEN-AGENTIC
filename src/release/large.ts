/** A release as large as asked for, to time the engine on. The same size always gives the same release. */
import { FORMAT, type ReleaseFile } from './model';

/**
 * `size` rules over services in groups of four, each with its own numbers, and
 * three changes that are fine in pairs and break one rule together.
 */
export function largeRelease(size: number): ReleaseFile {
  const values: ReleaseFile['values'] = {};
  const rules: ReleaseFile['rules'] = [];
  for (let i = 0; i < size; i++) {
    const s = `s${i}`;
    values[`${s}.window`] = { value: `${30 + (i % 17)}s`, owner: `Team ${i % 40}` };
    values[`${s}.delay`] = { value: `${10 + (i % 7)}s`, owner: `Team ${(i + 1) % 40}` };
    values[`${s}.kept`] = { value: '120s', owner: `Team ${(i + 2) % 40}` };
    rules.push({
      id: `R-${i}`,
      rule: `${s}.kept >= ${s}.window + ${s}.delay + 10s`,
      owner: `Team ${(i + 2) % 40}`,
    });
  }
  const at = `s${size >> 1}`;
  return {
    contextcourt: FORMAT,
    name: `${size} rules`,
    on: '2026-12-24',
    values,
    rules,
    changes: [
      { id: 'A', set: { [`${at}.window`]: '70s' } },
      { id: 'B', set: { [`${at}.delay`]: '35s' } },
      { id: 'C', set: { [`${at}.kept`]: '100s' } },
    ],
  };
}
