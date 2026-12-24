/** A result that anyone can work out again: the release, the day, the outcome and a receipt over all of it. */
import { digestPayload } from '../core/digest';
import { checkRelease, type Result } from './check';
import { openRelease, type ReleaseFile, type Problem } from './model';

export const ENGINE = 1;
export interface Sealed {
  contextcourt: 'release-result/1';
  engine: number;
  release: ReleaseFile;
  result: Result;
  receipt: string;
}
const receiptFor = async (release: ReleaseFile, result: Result): Promise<string> =>
  `rel_${(await digestPayload({ engine: ENGINE, release, result })).slice(0, 32)}`;

/** Check a release and seal the result. The day is written in, so that it reads the same later. */
export async function seal(
  raw: unknown,
  today = new Date(),
): Promise<{ ok: true; sealed: Sealed } | { ok: false; problems: Problem[] }> {
  const dated =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? { ...raw, on: (raw as ReleaseFile).on ?? today.toISOString().slice(0, 10) }
      : raw;
  const o = openRelease(dated);
  if (!o.ok) return o;
  const result = checkRelease(o.release);
  const release = o.release.file;
  return {
    ok: true,
    sealed: {
      contextcourt: 'release-result/1',
      engine: ENGINE,
      release,
      result,
      receipt: await receiptFor(release, result),
    },
  };
}

/** Work a sealed result out again from its release alone. */
export async function replay(raw: unknown): Promise<{ same: boolean; why: string; now?: Sealed }> {
  const s = raw as Partial<Sealed> | null;
  if (s?.contextcourt !== 'release-result/1' || typeof s.receipt !== 'string')
    return { same: false, why: 'This is not a sealed release result.' };
  if (s.engine !== ENGINE)
    return { same: false, why: `It was made by engine ${String(s.engine)}, and this is engine ${ENGINE}.` };
  const again = await seal(s.release);
  if (!again.ok)
    return { same: false, why: `The release in it cannot be read: ${again.problems[0]?.why ?? ''}` };
  const now = again.sealed;
  if (now.receipt !== s.receipt) return { same: false, why: `The receipt should be ${now.receipt}.`, now };
  // The words in the file could be changed while its receipt is left alone.
  if ((await receiptFor(s.release!, s.result!)) !== s.receipt)
    return { same: false, why: 'The result in the file was changed after it was sealed.', now };
  return {
    same: true,
    why: `Worked out again, and it is the same: ${now.result.verdict}, ${now.receipt}.`,
    now,
  };
}
