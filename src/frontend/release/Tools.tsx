/** Checking a result again, timing the engine in this tab, and opening a release of one's own. */
import { useEffect, useState } from 'react';
import { downloadJson } from '../download';
import { checkRelease } from '../../release/check';
import { Live } from '../../release/graph';
import { largeRelease } from '../../release/large';
import { openRelease, type Problem, type ReleaseFile } from '../../release/model';
import { replay, seal, type Sealed } from '../../release/record';
import type { Worked } from './work';

const ms = (n: number) => (n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString('en'));

export function Receipt({ file }: { file: ReleaseFile }) {
  const [sealed, setSealed] = useState<Sealed | null>(null);
  const [says, setSays] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSays(null);
    void seal(file).then((s) => live && setSealed(s.ok ? s.sealed : null));
    return () => {
      live = false;
    };
  }, [file]);
  if (!sealed) return <p>Working it out…</p>;
  const say = (r: Awaited<ReturnType<typeof replay>>) =>
    setSays(r.same ? r.why : `This is not what it was. ${r.why}`);
  return (
    <>
      <p>
        The receipt covers the release, the day its rules are read for, and the result. Anyone with the file
        can work it out again and gets the same receipt, or finds that something was changed.
      </p>
      <p className="mono">{sealed.receipt}</p>
      <p className="rel-row">
        <button type="button" className="button subtle" onClick={() => void replay(sealed).then(say)}>
          Work it out again
        </button>
        <button
          type="button"
          className="button subtle"
          onClick={() => downloadJson(`${sealed.receipt}.json`, sealed)}
        >
          Download the result
        </button>
        <label className="button subtle rel-pick">
          Check a file someone sent you
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                void f
                  .text()
                  .then((t) => replay(JSON.parse(t) as unknown))
                  .then(say, () => setSays('That file is not JSON.'));
            }}
          />
        </label>
      </p>
      <p role="status">{says}</p>
    </>
  );
}

interface Timing {
  size: number;
  read: number;
  whole: number;
  again: number;
  one: number;
}
/** The middle one of several runs, so that one slow moment does not count. */
const middle = (n: number, f: () => void): number => {
  const all = Array.from({ length: n }, () => {
    const t = performance.now();
    f();
    return performance.now() - t;
  });
  return all.sort((a, b) => a - b)[n >> 1]!;
};
function time(size: number): Timing {
  const file = largeRelease(size);
  let read = performance.now();
  const o = openRelease(file);
  read = performance.now() - read;
  if (!o.ok) throw new Error('The release made for timing cannot be read.');
  const live = new Live(o.release);
  const before = live.worked;
  const [a, b] = o.release.changes;
  let turn = false;
  const one = middle(41, () => {
    turn = !turn;
    live.set((turn ? a! : b!).set);
  });
  return {
    size,
    read,
    whole: middle(5, () => void checkRelease(o.release)),
    again: (live.worked - before) / 41,
    one,
  };
}

export function Speed({ w }: { w: Worked }) {
  const [rows, setRows] = useState<Timing[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <p>
        This release, in this tab: {ms(w.ms.check)} ms to check it, {ms(w.ms.repairs)} ms to find the ways to
        fix it{w.ms.groups ? `, ${ms(w.ms.groups)} ms for every combination` : ''}
        {w.plan ? `, ${ms(w.ms.plan)} ms for the order` : ''}.
      </p>
      <button
        type="button"
        className="button subtle"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setRows([]);
          // One size at a time, so that the page can draw in between.
          const sizes = [100, 1000, 10_000, 50_000];
          const next = () => {
            const size = sizes.shift();
            if (!size) return setBusy(false);
            const row = time(size);
            setRows((r) => [...r, row]);
            setTimeout(next, 30);
          };
          setTimeout(next, 30);
        }}
      >
        {busy ? 'Timing…' : 'Time it on larger releases'}
      </button>
      {rows.length > 0 && (
        <table className="rel-table">
          <thead>
            <tr>
              <th scope="col">Rules</th>
              <th scope="col">Read the file</th>
              <th scope="col">Check all of it</th>
              <th scope="col">After one value changes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.size}>
                <th scope="row">{r.size.toLocaleString('en')}</th>
                <td>{ms(r.read)} ms</td>
                <td>{ms(r.whole)} ms</td>
                <td>
                  {r.one < 0.01 ? 'under 0.01' : ms(r.one)} ms, {r.again} rule{r.again === 1 ? '' : 's'}{' '}
                  worked out again
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** Paste or pick a release file, and see what is wrong with it line by line. */
export function OwnFile(props: { start: ReleaseFile; onOpen: (f: ReleaseFile) => void }) {
  const [text, setText] = useState(() => JSON.stringify(props.start, null, 2));
  const [problems, setProblems] = useState<Problem[]>([]);
  const open = (t: string) => {
    let raw: unknown;
    try {
      raw = JSON.parse(t);
    } catch (e) {
      return setProblems([{ at: 'The file', why: `It is not JSON: ${(e as Error).message}` }]);
    }
    const o = openRelease(raw);
    setProblems(o.ok ? [] : o.problems);
    if (o.ok) props.onOpen(o.release.file);
  };
  return (
    <form
      className="rel-own"
      onSubmit={(e) => {
        e.preventDefault();
        open(text);
      }}
    >
      <label htmlFor="own-text">Your release, as JSON. It is read in this tab and goes nowhere.</label>
      <textarea
        id="own-text"
        className="input"
        rows={16}
        spellCheck={false}
        value={text}
        aria-invalid={problems.length > 0}
        aria-describedby="own-problems"
        onChange={(e) => setText(e.target.value)}
      />
      <div id="own-problems" role="alert">
        {problems.length > 0 && (
          <ul>
            {problems.slice(0, 12).map((p, i) => (
              <li key={i}>
                <span className="mono">{p.at}</span> {p.why}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="rel-row">
        <button className="button primary">Check this release</button>
        <label className="button subtle rel-pick">
          Open a file
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                void f.text().then((t) => {
                  setText(t);
                  open(t);
                });
            }}
          />
        </label>
      </div>
    </form>
  );
}
