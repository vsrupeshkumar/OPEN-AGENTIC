/**
 * Three small services that really run, on a clock that is only a number.
 *
 * Checkout sends a payment message and repeats it, with the same key, until it
 * hears back or its retry window ends. The queue delivers a message after up to
 * its longest delay. Payments charges a card once per key for as long as it
 * remembers the key. Nothing here knows of the rule: whether a customer is
 * charged twice is what happens, not what is worked out.
 *
 * Taken as given: a key is remembered from its first charge and a repeat does
 * not renew it, and the queue neither loses nor holds a message for longer than
 * its longest delay.
 */
export interface Settings {
  /** All in seconds. */
  retryWindow: number;
  queueDelay: number;
  retention: number;
}
export interface Happened {
  at: number;
  what: 'sent' | 'charged' | 'repeat refused' | 'charged again' | 'record expired' | 'reply lost';
  key: string;
}
export interface Run {
  payments: number;
  messages: number;
  charges: number;
  twice: string[];
  /** The longest time between a charge and a repeat of it reaching payments. */
  latest: number;
  /** All that happened to the payment that waited longest. */
  trace: Happened[];
}

/** Things to do, in order of time, and in the order they were put in when the time is the same. */
class Clock {
  now = 0;
  private n = 0;
  private readonly heap: Array<{ at: number; n: number; run: () => void }> = [];
  private readonly less = (i: number, j: number) =>
    this.heap[i]!.at < this.heap[j]!.at ||
    (this.heap[i]!.at === this.heap[j]!.at && this.heap[i]!.n < this.heap[j]!.n);
  private swap(i: number, j: number) {
    [this.heap[i], this.heap[j]] = [this.heap[j]!, this.heap[i]!];
  }
  after(wait: number, run: () => void) {
    this.heap.push({ at: this.now + wait, n: this.n++, run });
    for (let i = this.heap.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  runAll() {
    while (this.heap.length) {
      const next = this.heap[0]!;
      const last = this.heap.pop()!;
      if (this.heap.length) {
        this.heap[0] = last;
        for (let i = 0; ;) {
          const [l, r] = [2 * i + 1, 2 * i + 2];
          let m = i;
          if (l < this.heap.length && this.less(l, m)) m = l;
          if (r < this.heap.length && this.less(r, m)) m = r;
          if (m === i) break;
          this.swap(i, m);
          i = m;
        }
      }
      this.now = next.at;
      next.run();
    }
  }
}
interface Message {
  key: string;
  reply: () => void;
}

class Queue {
  delivered = 0;
  constructor(
    private readonly clock: Clock,
    private readonly delay: (key: string, attempt: number) => number,
    private readonly to: (m: Message) => void,
  ) {}
  send(m: Message, attempt: number) {
    this.clock.after(this.delay(m.key, attempt), () => {
      this.delivered++;
      this.to(m);
    });
  }
}

class Payments {
  charges = 0;
  latest = { key: '', wait: 0 };
  private readonly remembered = new Map<string, number>();
  private readonly first = new Map<string, number>();
  readonly twice = new Set<string>();
  constructor(
    private readonly clock: Clock,
    private readonly retention: number,
    private readonly log: (what: Happened['what'], key: string, at?: number) => void,
  ) {}
  receive(m: Message) {
    const until = this.remembered.get(m.key);
    const first = this.first.get(m.key);
    if (first !== undefined && this.clock.now - first > this.latest.wait)
      this.latest = { key: m.key, wait: this.clock.now - first };
    if (until !== undefined && this.clock.now < until) {
      this.log('repeat refused', m.key);
      return m.reply();
    }
    if (until !== undefined) this.log('record expired', m.key, until);
    this.remembered.set(m.key, this.clock.now + this.retention);
    this.charges++;
    if (first === undefined) this.first.set(m.key, this.clock.now);
    else this.twice.add(m.key);
    this.log(first === undefined ? 'charged' : 'charged again', m.key);
    m.reply();
  }
}

class Checkout {
  private readonly answered = new Set<string>();
  constructor(
    private readonly clock: Clock,
    private readonly window: number,
    private readonly queue: { send(m: Message, attempt: number): void },
    private readonly lost: (key: string) => boolean,
    private readonly log: (what: Happened['what'], key: string) => void,
  ) {}
  pay(key: string) {
    const start = this.clock.now;
    let attempt = 0;
    const send = () => {
      if (this.answered.has(key)) return;
      this.log('sent', key);
      this.queue.send(
        {
          key,
          reply: () => {
            if (this.lost(key)) this.log('reply lost', key);
            else this.answered.add(key);
          },
        },
        attempt,
      );
      // Waits twice as long each time, and tries once more as the window ends.
      const wait = Math.min(5 * 2 ** attempt++, start + this.window - this.clock.now);
      if (wait > 0) this.clock.after(wait, send);
    };
    send();
  }
}

/** Run a number of made-up payments. The same seed gives the same run. */
export function runPayments(s: Settings, payments = 1000, seed = 1): Run {
  for (const n of [s.retryWindow, s.queueDelay, s.retention])
    if (!Number.isFinite(n) || n < 0 || n > 86_400)
      throw new RangeError('Times go from 0 to 86,400 seconds.');
  const chance = (key: string, salt: number): number => {
    let h = (seed * 2654435761 + salt * 40503) >>> 0;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  const clock = new Clock();
  const all = new Map<string, Happened[]>();
  const log = (what: Happened['what'], key: string, at = clock.now) => {
    const l = all.get(key);
    if (l) l.push({ at, what, key });
    else all.set(key, [{ at, what, key }]);
  };
  const service = new Payments(clock, s.retention, log);
  // One payment in twenty meets a bad network: no reply gets back, the first message is quick, and the queue is backed up after.
  const unlucky = (key: string) => key === 'pay-0' || chance(key, 1) < 0.05;
  const queue = new Queue(
    clock,
    (key, attempt) =>
      unlucky(key)
        ? attempt === 0
          ? 0
          : s.queueDelay
        : Math.round(chance(key, 2 + attempt) * s.queueDelay * 1000) / 1000,
    (m) => service.receive(m),
  );
  const checkout = new Checkout(clock, s.retryWindow, queue, unlucky, log);
  for (let i = 0; i < payments; i++) clock.after(i, () => checkout.pay(`pay-${i}`));
  clock.runAll();
  const key = service.twice.has('pay-0') || !service.twice.size ? 'pay-0' : [...service.twice][0]!;
  return {
    payments,
    messages: queue.delivered,
    charges: service.charges,
    twice: [...service.twice],
    latest: Math.round(service.latest.wait * 1000) / 1000,
    trace: (all.get(key) ?? []).slice().sort((a, b) => a.at - b.at),
  };
}
