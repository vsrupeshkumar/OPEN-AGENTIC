/**
 * The live field: a dot-matrix of square cells over a slowly morphing noise
 * landscape. Islands of cells fill where the noise rises above a waterline,
 * brighten at their shorelines, leave outlined "glitch" squares just outside
 * them, and carry a slow accent band through them. Rare sparks blink.
 *
 * Everything here is pure and deterministic (seeded hash noise, no Math.random)
 * so the look is reproducible and testable in Node. The canvas renderer in
 * `LiveField.tsx` only turns these cells into pixels.
 */

/** 32-bit integer hash → [0, 1). Deterministic across platforms. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
  h = (h + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth 3D value noise in [0, 1]. */
export function valueNoise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u);
  const x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u);
  const x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/** Two-octave fractal noise, normalized to [0, 1]. */
export function fbm(x: number, y: number, z: number, seed = 0): number {
  return (valueNoise3(x, y, z, seed) * 2 + valueNoise3(x * 2.03, y * 2.03, z * 1.7, seed + 17)) / 3;
}

export type CellKind = 'none' | 'fill' | 'edge' | 'spark';

export interface Cell {
  kind: CellKind;
  /** 0..1: how lit the cell is (drives size and alpha). */
  intensity: number;
  /** In the slow accent band (drawn in the variant's accent color). */
  accent: boolean;
}

export interface FieldParams {
  seed: number;
  /** Noise frequency per cell. Smaller → larger islands. */
  scale: number;
  /** Waterline in [0, 1]: higher → fewer, smaller islands. */
  level: number;
  /** Width of the bright shoreline, in noise units. */
  shore: number;
  /** Probability that an empty cell blinks a spark in a given tick. */
  sparkRate: number;
}

export const DEFAULT_FIELD: FieldParams = {
  seed: 7,
  scale: 0.06,
  level: 0.5,
  shore: 0.05,
  sparkRate: 0.0035,
};

const NONE: Cell = Object.freeze({ kind: 'none', intensity: 0, accent: false }) as Cell;

/**
 * The cell at grid position (col, row) at time t (seconds).
 * Pure: the same inputs always give the same cell.
 */
export function cellAt(col: number, row: number, t: number, p: FieldParams = DEFAULT_FIELD): Cell {
  const z = t * 0.07;
  // A slow domain warp makes the islands flow rather than just fade.
  const wx = col * p.scale + (valueNoise3(row * 0.02, z * 0.6, 3.1, p.seed + 5) - 0.5) * 1.6;
  const wy = row * p.scale + (valueNoise3(col * 0.02, z * 0.6, 7.7, p.seed + 9) - 0.5) * 1.6;
  const v = fbm(wx, wy, z, p.seed);
  const d = v - p.level;

  if (d >= 0) {
    // Inside an island: bright at the shore, dimmer and sparser inland.
    const shore = Math.max(0, 1 - d / p.shore);
    const inland = 0.32 + 0.38 * hash3(col, row, Math.floor(t * 1.5), p.seed + 3);
    const intensity = Math.min(1, Math.max(inland, shore));
    const band = fbm(wx * 0.55 + 11, wy * 0.55 - 4, z * 1.3, p.seed + 41);
    return { kind: 'fill', intensity, accent: band > 0.66 };
  }
  if (d > -p.shore * 0.7) {
    // Just outside: outlined squares that flicker like a scan edge.
    const flick = hash3(col, row, Math.floor(t * 4), p.seed + 23);
    if (flick < 0.55)
      return { kind: 'edge', intensity: 0.35 + 0.5 * (1 + d / (p.shore * 0.7)), accent: false };
    return NONE;
  }
  // Open water: rare sparks.
  if (hash3(col, row, Math.floor(t * 2), p.seed + 31) < p.sparkRate) {
    return { kind: 'spark', intensity: 1, accent: false };
  }
  return NONE;
}

/** Share of cells of each kind over a grid, for tests and tuning. */
export function census(cols: number, rows: number, t: number, p: FieldParams = DEFAULT_FIELD) {
  const counts: Record<CellKind, number> = { none: 0, fill: 0, edge: 0, spark: 0 };
  let accent = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cellAt(c, r, t, p);
      counts[cell.kind]++;
      if (cell.accent) accent++;
    }
  }
  const n = cols * rows;
  return {
    none: counts.none / n,
    fill: counts.fill / n,
    edge: counts.edge / n,
    spark: counts.spark / n,
    accent: accent / n,
  };
}

/** Palettes: product palette values (blue, purple, orange ramps). */
export interface FieldPalette {
  /** RGB triplets. */
  cell: [number, number, number];
  edge: [number, number, number];
  accent: [number, number, number];
  spark: [number, number, number];
  /** Maximum alpha for a fully lit cell. */
  alpha: number;
}

export const PALETTES = {
  /** On the light page: brand-blue cells, a purple accent band, yellow sparks. */
  light: {
    cell: [24, 104, 219], // Blue700 #1868DB, color.background.brand.bold
    edge: [102, 157, 241], // Blue400 #669DF1, color.background.accent.blue.subtle
    accent: [150, 74, 192], // Purple700 #964AC0, color.background.accent.purple.bolder
    spark: [251, 200, 40], // Orange300 #FBC828, color.background.warning.bold
    alpha: 0.42,
  },
  /** On dark (neutral bold) panels: light-blue cells, purple band, white sparks. */
  dark: {
    cell: [102, 157, 241], // Blue400 #669DF1, dark color.text.brand
    edge: [143, 184, 246], // Blue300 #8FB8F6, dark color.text.information
    accent: [201, 124, 244], // Purple400 #C97CF4, color.background.accent.purple.subtle
    spark: [255, 255, 255], // color.text.inverse
    alpha: 0.9,
  },
} satisfies Record<string, FieldPalette>;

export type FieldVariant = keyof typeof PALETTES;

/* ------------------------------------------------------------------------ */
/* Ticker and annotations: built only from values the app actually has.     */
/* ------------------------------------------------------------------------ */

export interface LiveStats {
  /** Benchmark numbers computed in this browser; undefined until measured. */
  fpr?: number;
  f1?: number;
  probeF1?: number;
  scenarios?: number;
  /** Sandbox store counts. */
  cases?: number;
  pending?: number;
  executed?: number;
  verified?: number;
}

const f3 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? '…' : x.toFixed(3));
const n0 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? '…' : String(Math.round(x)));

/**
 * Ticker items for the landing page. A value not yet measured shows as "…",
 * never as a made-up number.
 */
export function heroTicker(s: LiveStats): string[] {
  return [
    'No evidence, no verdict',
    `False-alarm rate ${f3(s.fpr)}`,
    `F1 ${f3(s.f1)}`,
    `Unseen probe F1 ${f3(s.probeF1)}`,
    `Labeled scenarios ${n0(s.scenarios)}`,
    `Open cases ${n0(s.cases)}`,
    `Awaiting review ${n0(s.pending)}`,
    `Executed ${n0(s.executed)}`,
    `Verified by read-back ${n0(s.verified)}`,
    'Engine: this tab',
    'Agents draft · people decide',
  ];
}

export interface Annotation {
  label: string;
  value: string;
}

/** The four floating labels over the hero field, one per step of a release check. */
export function heroAnnotations(): Annotation[] {
  return [
    { label: 'Ask 01: every team’s site', value: 'own rules' },
    { label: 'Check 02: all changes together', value: 'no model' },
    { label: 'Mend 03: each repair', value: 'checked again' },
    { label: 'Decide 04: what is released', value: 'a person' },
  ];
}

export interface RailState {
  mode: 'local';
  pending: number;
  view: string;
  version: string;
}

/** The app-wide status rail: mode, queue and invariants. */
export function railTicker(r: RailState): string[] {
  return [
    `View ${r.view}`,
    `Awaiting review ${r.pending}`,
    'No evidence, no verdict',
    'Verdicts only downgrade',
    'Agents draft · people decide',
    'Writes read back · steps chained',
    r.version,
  ];
}

/** Center status text of the rail. */
export function railStatus(mode: RailState['mode']): { text: string; ok: boolean } {
  return { text: `Engine online · ${mode} engine`, ok: true };
}
