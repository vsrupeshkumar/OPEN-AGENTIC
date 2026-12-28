/**
 * The language rules are written in, and how it is evaluated.
 *
 *   payments.dedup_retention >= checkout.retry_window + messages.max_queue_delay + 10s
 *   if worker.reads_customer_name then api.serves_customer_name
 *   sum(memory.*) <= 16GiB
 *   api.version satisfies "^2.1.0"
 *   deploy.color in {'blue', 'green'} unless deploy.frozen
 *
 * A rule comes to true, false or unknown. Unknown is never taken for true.
 */
import {
  ONE,
  ZERO,
  add,
  cmp,
  div,
  inDoubt,
  mul,
  neg,
  order,
  readValue,
  same,
  sub,
  type Dim,
  type Rat,
  type Value,
} from './value';

export type Op = '>=' | '<=' | '>' | '<' | '==' | '!=';
export type Node =
  | { k: 'lit'; v: Value }
  | { k: 'ref'; key: string }
  | { k: 'fold'; fn: 'sum' | 'min' | 'max'; args: Node[] }
  | { k: 'math'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { k: 'cmp'; op: Op; a: Node; b: Node }
  | { k: 'in'; a: Node; list: Value[] }
  | { k: 'range'; a: Node; range: string }
  | { k: 'and' | 'or'; items: Node[] }
  | { k: 'not'; a: Node };

/** Something wrong with a rule, said so that its author can put it right. */
export class RuleError extends Error {}

const MAX_RULE = 2000;
const MAX_DEPTH = 60;
const TOKEN =
  /\s*(?:(>=|<=|==|!=|&&|\|\||[><=+*/(){},!-])|'([^']*)'|"([^"]*)"|([$€£₹]\s?\d[\d,]*(?:\.\d+)?)|(v?\d+\.\d+\.\d+(?:-[\w.]+)?)|(\d[\d,]*(?:\.\d+)?\s?(?:%|[A-Za-z]+\b)?)|([A-Za-z_]\w*(?:\*(?=\.))?(?:[./-](?:\w+\*?(?!\w)|\*))*))/y;
const WORDS = new Set(['if', 'then', 'implies', 'unless', 'and', 'or', 'not', 'in', 'satisfies', 'is']);
type Token = { t: 'op' | 'text' | 'lit' | 'word' | 'key'; s: string; at: number };

function tokens(s: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (s.slice(i).trim()) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(s);
    if (!m) throw new RuleError(`Cannot read “${s.slice(i).trim().slice(0, 20)}” in the rule.`);
    const at = m.index + m[0].length - m[0].trimStart().length;
    if (m[1]) out.push({ t: 'op', s: m[1], at });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ t: 'text', s: m[2] ?? m[3]!, at });
    else if (m[4] || m[5]) out.push({ t: 'lit', s: m[4] ?? m[5]!, at });
    else if (m[6]) {
      // "10 and" is a number and a word, "10 s" is ten seconds.
      const word = /\s?([A-Za-z]+)$/.exec(m[6]);
      if (word && WORDS.has(word[1]!)) {
        out.push({ t: 'lit', s: m[6].slice(0, -word[0].length), at });
        out.push({ t: 'word', s: word[1]!, at });
      } else out.push({ t: 'lit', s: m[6], at });
    } else out.push({ t: WORDS.has(m[7]!) ? 'word' : 'key', s: m[7]!, at });
    i = TOKEN.lastIndex;
  }
  return out;
}

/** Read a rule. `keys` are the values there are, for patterns such as memory.*. */
export function parse(text: string, keys: readonly string[] = []): Node {
  if (text.length > MAX_RULE) throw new RuleError(`A rule may have ${MAX_RULE} characters.`);
  const ts = tokens(text);
  let i = 0;
  let depth = 0;
  const peek = (s: string): boolean => ts[i] !== undefined && ts[i]!.t !== 'text' && ts[i]!.s === s;
  const take = (...s: string[]): string | null => {
    const hit = s.find(peek);
    if (hit) i++;
    return hit ?? null;
  };
  const need = (s: string): void => {
    if (!take(s)) throw new RuleError(`Expected “${s}” ${ts[i] ? `before “${ts[i]!.s}”` : 'at the end'}.`);
  };
  const deep = <T>(f: () => T): T => {
    if (++depth > MAX_DEPTH) throw new RuleError('The rule is nested too deeply.');
    const r = f();
    depth--;
    return r;
  };

  const rule = (): Node =>
    deep(() => {
      let r: Node;
      if (take('if')) {
        const a = either();
        need('then');
        r = { k: 'or', items: [{ k: 'not', a }, rule()] };
      } else {
        r = either();
        if (take('implies')) r = { k: 'or', items: [{ k: 'not', a: r }, rule()] };
      }
      while (take('unless')) r = { k: 'or', items: [r, either()] };
      return r;
    });
  const either = (): Node => {
    const items = [both()];
    while (take('or', '||')) items.push(both());
    return items.length === 1 ? items[0]! : { k: 'or', items };
  };
  const both = (): Node => {
    const items = [one()];
    while (take('and', '&&')) items.push(one());
    return items.length === 1 ? items[0]! : { k: 'and', items };
  };
  const one = (): Node => (take('not', '!') ? { k: 'not', a: deep(one) } : compared());
  const compared = (): Node => {
    const a = sum();
    const op = take('>=', '<=', '==', '!=', '>', '<', '=', 'is');
    if (op) {
      if (op === 'is' && take('not')) return { k: 'cmp', op: '!=', a, b: sum() };
      const r: Node = { k: 'cmp', op: op === '=' || op === 'is' ? '==' : (op as Op), a, b: sum() };
      if (['>=', '<=', '==', '!=', '>', '<', '='].some(peek))
        throw new RuleError('Compare two sides at a time: write “a <= b and b <= c”.');
      return r;
    }
    if (take('in')) {
      need('{');
      const list: Value[] = [];
      do {
        const v = atom();
        if (v.k !== 'lit') throw new RuleError('A list holds fixed values.');
        list.push(v.v);
      } while (take(','));
      need('}');
      return { k: 'in', a, list };
    }
    if (take('satisfies')) {
      const t = ts[i++];
      if (t?.t !== 'text' || !readRange(t.s))
        throw new RuleError('A version range is written like "^2.1.0", "~2.1.0" or ">=2.1.0".');
      return { k: 'range', a, range: t.s };
    }
    return a;
  };
  const sum = (): Node => {
    let a = product();
    for (let op = take('+', '-'); op; op = take('+', '-')) a = { k: 'math', op: op as '+', a, b: product() };
    return a;
  };
  const product = (): Node => {
    let a = atom();
    for (let op = take('*', '/'); op; op = take('*', '/')) a = { k: 'math', op: op as '*', a, b: atom() };
    return a;
  };
  const atom = (): Node => {
    if (take('(')) {
      const r = rule();
      need(')');
      return r;
    }
    if (take('-'))
      return {
        k: 'math',
        op: '-',
        a: { k: 'lit', v: { t: 'amount', q: ZERO, dim: 'number' } },
        b: deep(atom),
      };
    const t = ts[i++];
    if (!t) throw new RuleError('The rule stops too early.');
    if (t.t === 'text') return { k: 'lit', v: readValue(t.s)! };
    if (t.t === 'lit') {
      const v = readValue(t.s);
      if (!v || v.t === 'name') throw new RuleError(`“${t.s}” has a unit this does not know.`);
      return { k: 'lit', v };
    }
    if (t.t === 'key') {
      if (t.s === 'true' || t.s === 'false') return { k: 'lit', v: { t: 'switch', on: t.s === 'true' } };
      if ((t.s === 'sum' || t.s === 'min' || t.s === 'max') && take('(')) {
        const args: Node[] = [];
        do {
          const p = ts[i];
          if (p?.t === 'key' && p.s.includes('*')) {
            i++;
            const found = matching(p.s, keys);
            if (!found.length) throw new RuleError(`No value fits ${p.s}.`);
            args.push(...found.map((key): Node => ({ k: 'ref', key })));
          } else args.push(sum());
        } while (take(','));
        need(')');
        return { k: 'fold', fn: t.s, args };
      }
      if (t.s.includes('*')) throw new RuleError(`Put ${t.s} inside sum, min or max.`);
      return { k: 'ref', key: t.s };
    }
    throw new RuleError(`“${t.s}” does not belong there.`);
  };
  const r = rule();
  if (i < ts.length) throw new RuleError(`“${ts[i]!.s}” does not belong there.`);
  return r;
}

const matching = (pattern: string, keys: readonly string[]): string[] => {
  const parts = pattern.split('*');
  return keys.filter((k) => {
    if (!k.startsWith(parts[0]!) || !k.endsWith(parts[parts.length - 1]!)) return false;
    let at = 0;
    for (const p of parts) {
      const j = k.indexOf(p, at);
      if (j < 0) return false;
      at = j + p.length;
    }
    return k.length >= pattern.length;
  });
};

const readRange = (s: string): { op: string; v: Value & { t: 'version' } } | null => {
  const m = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(s.trim());
  const v = m && readValue(m[2]!);
  return v?.t === 'version' ? { op: m![1] ?? '=', v } : null;
};
function inRange(v: Value & { t: 'version' }, range: string): boolean {
  const r = readRange(range)!;
  const c = order(v, r.v)!;
  if (r.op === '=') return c === 0;
  if (r.op[0] === '>') return r.op === '>' ? c > 0 : c >= 0;
  if (r.op[0] === '<') return r.op === '<' ? c < 0 : c <= 0;
  if (c < 0) return false;
  // As npm reads them: a pre-release only fits a range that names one of the same version.
  if (v.pre && !(r.v.pre && v.p.every((x, i) => x === r.v.p[i]))) return false;
  const [a, b, d] = r.v.p;
  if (r.op === '~') return v.p[0] === a && v.p[1] === b;
  return a > 0
    ? v.p[0] === a
    : b > 0
      ? v.p[0] === 0 && v.p[1] === b
      : v.p[0] === 0 && v.p[1] === 0 && v.p[2] === d;
}

export type Get = (key: string) => Value | undefined;
const KIND = (v: Value): string =>
  v.t === 'amount'
    ? v.dim === 'number'
      ? 'a number'
      : v.dim === 'time'
        ? 'a time'
        : v.dim === 'bytes'
          ? 'a size'
          : v.dim === 'percent'
            ? 'a percentage'
            : 'money'
    : v.t === 'switch'
      ? 'true or false'
      : v.t === 'name'
        ? 'a name'
        : 'a version';
const asSwitch = (v: Value | undefined): boolean | undefined => {
  if (v === undefined) return undefined;
  if (v.t !== 'switch') throw new RuleError(`Expected true or false, found ${KIND(v)}.`);
  return v.on;
};
const asAmount = (v: Value): Value & { t: 'amount' } => {
  if (v.t !== 'amount') throw new RuleError(`Cannot calculate with ${KIND(v)}.`);
  return v;
};

/** An amount or other value; undefined when something it needs is not known. */
export function valueOf(n: Node, get: Get): Value | undefined {
  switch (n.k) {
    case 'lit':
      return n.v;
    case 'ref':
      return get(n.key);
    case 'fold': {
      let acc: (Value & { t: 'amount' }) | undefined;
      let missing = false;
      for (const a of n.args) {
        const raw = valueOf(a, get);
        if (raw === undefined) {
          missing = true;
          continue;
        }
        const v = asAmount(raw);
        if (!acc) acc = v;
        else {
          if (acc.dim !== v.dim) throw new RuleError(`Cannot put ${KIND(acc)} and ${KIND(v)} together.`);
          const c = cmp(v.q, acc.q);
          acc = n.fn === 'sum' ? { ...acc, q: add(acc.q, v.q) } : (n.fn === 'min' ? c < 0 : c > 0) ? v : acc;
        }
      }
      return missing ? undefined : acc;
    }
    case 'math': {
      const x = valueOf(n.a, get);
      const y = valueOf(n.b, get);
      if (x === undefined || y === undefined) return undefined;
      const a = asAmount(x);
      const b = asAmount(y);
      if (n.op === '+' || n.op === '-') {
        // A leading minus is written as nought less something, and nought has no unit.
        const dim: Dim = a.q === ZERO && a.dim === 'number' ? b.dim : a.dim;
        if (dim !== b.dim) throw new RuleError(`Cannot put ${KIND(a)} and ${KIND(b)} together.`);
        return { t: 'amount', q: n.op === '+' ? add(a.q, b.q) : sub(a.q, b.q), dim };
      }
      if (n.op === '*') {
        if (a.dim !== 'number' && b.dim !== 'number')
          throw new RuleError(`Cannot multiply ${KIND(a)} by ${KIND(b)}.`);
        return { t: 'amount', q: mul(a.q, b.q), dim: a.dim === 'number' ? b.dim : a.dim };
      }
      if (b.q.n === 0n) throw new RuleError('Divided by nought.');
      if (b.dim !== 'number' && a.dim !== b.dim)
        throw new RuleError(`Cannot divide ${KIND(a)} by ${KIND(b)}.`);
      return { t: 'amount', q: div(a.q, b.q), dim: b.dim === 'number' ? a.dim : 'number' };
    }
    default: {
      const on = holds(n, get);
      return on === undefined ? undefined : { t: 'switch', on };
    }
  }
}

const unlike = (a: Value, b: Value): RuleError => {
  if (!inDoubt(a, b)) return new RuleError(`Cannot compare ${KIND(a)} with ${KIND(b)}.`);
  const s = (a.t === 'amount' && a.as) || (b.t === 'amount' && b.as);
  return new RuleError(
    `${s} is one thing as a number and another as a version. Give the values "unit": "version", or write the number without the last 0.`,
  );
};

/** Whether a rule holds: true, false, or undefined when that is not known. */
export function holds(n: Node, get: Get): boolean | undefined {
  switch (n.k) {
    case 'and':
    case 'or': {
      const settles = n.k === 'or';
      let open = false;
      for (const x of n.items) {
        const r = holds(x, get);
        if (r === settles) return settles;
        if (r === undefined) open = true;
      }
      return open ? undefined : !settles;
    }
    case 'not': {
      const r = holds(n.a, get);
      return r === undefined ? undefined : !r;
    }
    case 'cmp': {
      const a = valueOf(n.a, get);
      const b = valueOf(n.b, get);
      if (a === undefined || b === undefined) return undefined;
      if (n.op === '==' || n.op === '!=') {
        const eq = same(a, b);
        if (eq === null) throw unlike(a, b);
        return n.op === '==' ? eq : !eq;
      }
      const c = order(a, b);
      if (c === null) throw unlike(a, b);
      return n.op === '>=' ? c >= 0 : n.op === '<=' ? c <= 0 : n.op === '>' ? c > 0 : c < 0;
    }
    case 'in': {
      const a = valueOf(n.a, get);
      return a === undefined ? undefined : n.list.some((v) => same(a, v) === true);
    }
    case 'range': {
      const a = valueOf(n.a, get);
      if (a === undefined) return undefined;
      if (a.t !== 'version') throw new RuleError(`Expected a version, found ${KIND(a)}.`);
      return inRange(a, n.range);
    }
    default:
      return asSwitch(valueOf(n, get));
  }
}

/** Every value a rule reads. */
export function refs(n: Node, into = new Set<string>()): Set<string> {
  if (n.k === 'ref') into.add(n.key);
  else if (n.k === 'fold') n.args.forEach((x) => refs(x, into));
  else if (n.k === 'and' || n.k === 'or') n.items.forEach((x) => refs(x, into));
  else if ('a' in n) {
    refs(n.a, into);
    if ('b' in n) refs(n.b, into);
  }
  return into;
}
/** Every comparison in a rule, and every value it reads as true or false or against a list. */
export function comparisons(n: Node, into: Array<Node & { k: 'cmp' }> = []): Array<Node & { k: 'cmp' }> {
  if (n.k === 'cmp') into.push(n);
  else if (n.k === 'and' || n.k === 'or') n.items.forEach((x) => comparisons(x, into));
  else if (n.k === 'not') comparisons(n.a, into);
  return into;
}

/** A sum of values, each times a number, plus a number. */
export interface Linear {
  of: Map<string, Rat>;
  plus: Rat;
}
const scaled = (l: Linear, by: Rat): Linear => ({
  of: new Map([...l.of].map(([k, c]) => [k, mul(c, by)])),
  plus: mul(l.plus, by),
});
/** The same amount as such a sum, or null when it is not one. */
export function linear(n: Node): Linear | null {
  if (n.k === 'lit') return n.v.t === 'amount' ? { of: new Map(), plus: n.v.q } : null;
  if (n.k === 'ref') return { of: new Map([[n.key, ONE]]), plus: ZERO };
  if (n.k === 'fold') {
    if (n.fn !== 'sum') return null;
    return n.args.reduce<Linear | null>((acc, x) => joined(acc, linear(x), ONE), {
      of: new Map(),
      plus: ZERO,
    });
  }
  if (n.k !== 'math') return null;
  const a = linear(n.a);
  const b = linear(n.b);
  if (!a || !b) return null;
  if (n.op === '+') return joined(a, b, ONE);
  if (n.op === '-') return joined(a, b, neg(ONE));
  if (n.op === '*') return !a.of.size ? scaled(b, a.plus) : !b.of.size ? scaled(a, b.plus) : null;
  return b.of.size || b.plus.n === 0n ? null : scaled(a, div(ONE, b.plus));
}
function joined(a: Linear | null, b: Linear | null, by: Rat): Linear | null {
  if (!a || !b) return null;
  const of = new Map(a.of);
  for (const [k, c] of b.of) {
    const n = add(of.get(k) ?? ZERO, mul(c, by));
    if (n.n === 0n) of.delete(k);
    else of.set(k, n);
  }
  return { of, plus: add(a.plus, mul(b.plus, by)) };
}
/** What is left between the two sides: at or above nought when an ordering rule holds. */
export function slack(n: Node): { sum: Linear; strict: boolean } | null {
  if (n.k !== 'cmp' || n.op === '==' || n.op === '!=') return null;
  const a = linear(n.a);
  const b = linear(n.b);
  const up = n.op[0] === '>';
  const sum = up ? joined(a, b, neg(ONE)) : joined(b, a, neg(ONE));
  return sum && { sum, strict: n.op.length === 1 };
}

/** Every plain sum that an amount can come to: more than one when it takes the largest or smallest of several. */
export function sums(n: Node): Linear[] {
  const one = linear(n);
  if (one) return [one];
  const cap = (xs: Linear[]) => xs.slice(0, 64);
  if (n.k === 'fold') {
    if (n.fn !== 'sum') return cap(n.args.flatMap(sums));
    return n.args.reduce<Linear[]>(
      (acc, x) => cap(acc.flatMap((a) => sums(x).map((b) => joined(a, b, ONE)!))),
      [{ of: new Map(), plus: ZERO }],
    );
  }
  if (n.k !== 'math') return [];
  const [as, bs] = [sums(n.a), sums(n.b)];
  if (n.op === '+' || n.op === '-')
    return cap(as.flatMap((a) => bs.map((b) => joined(a, b, n.op === '+' ? ONE : neg(ONE))!)));
  if (bs.length === 1 && !bs[0]!.of.size) {
    const by = bs[0]!.plus;
    if (n.op === '*') return as.map((a) => scaled(a, by));
    return by.n === 0n ? [] : as.map((a) => scaled(a, div(ONE, by)));
  }
  if (n.op === '*' && as.length === 1 && !as[0]!.of.size) return bs.map((b) => scaled(b, as[0]!.plus));
  return [];
}
