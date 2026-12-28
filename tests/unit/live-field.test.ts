import { describe, expect, it } from 'vitest';
import {
  cellAt,
  census,
  DEFAULT_FIELD,
  fbm,
  hash3,
  heroAnnotations,
  heroTicker,
  PALETTES,
  railStatus,
  railTicker,
  valueNoise3,
} from '../../src/frontend/live/field';

describe('live field: noise', () => {
  it('hash and noise are deterministic and stay in [0, 1]', () => {
    for (let i = 0; i < 500; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      const z = i * 0.05;
      const h = hash3(i, i * 3, i * 7, 5);
      expect(h).toBe(hash3(i, i * 3, i * 7, 5));
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      const n = valueNoise3(x, y, z, 2);
      expect(n).toBe(valueNoise3(x, y, z, 2));
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      const f = fbm(x, y, z, 2);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    }
  });

  it('noise is continuous: a tiny step gives a tiny change', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.73;
      const y = i * 0.29;
      expect(Math.abs(valueNoise3(x, y, 1) - valueNoise3(x + 1e-4, y, 1))).toBeLessThan(1e-2);
    }
  });

  it('different seeds give different landscapes', () => {
    let differ = 0;
    for (let i = 0; i < 100; i++)
      if (valueNoise3(i * 0.5, i * 0.3, 0, 1) !== valueNoise3(i * 0.5, i * 0.3, 0, 2)) differ++;
    expect(differ).toBeGreaterThan(90);
  });
});

describe('live field: cells', () => {
  it('is pure: the same cell at the same time is identical', () => {
    for (let c = 0; c < 40; c++) expect(cellAt(c, 7, 3.2)).toEqual(cellAt(c, 7, 3.2));
  });

  it('has islands, shorelines, open water and rare sparks at every time sampled', () => {
    for (const t of [0, 4, 17, 60, 300]) {
      const s = census(140, 80, t);
      expect(s.fill).toBeGreaterThan(0.15);
      expect(s.fill).toBeLessThan(0.75);
      expect(s.none).toBeGreaterThan(0.2);
      expect(s.edge).toBeGreaterThan(0.01);
      expect(s.spark).toBeLessThan(0.01);
      expect(s.accent).toBeLessThan(s.fill);
    }
  });

  it('moves over time but slowly', () => {
    let changed = 0;
    let total = 0;
    for (let r = 0; r < 40; r++)
      for (let c = 0; c < 60; c++) {
        total++;
        if (cellAt(c, r, 10).kind !== cellAt(c, r, 10.04).kind) changed++;
      }
    expect(changed).toBeGreaterThan(0);
    // Between two frames at 24 fps, most of the field stays put.
    expect(changed / total).toBeLessThan(0.3);
  });

  it('intensity is in [0, 1] and a higher waterline floods less', () => {
    for (let c = 0; c < 50; c++) {
      const k = cellAt(c, 3, 1).intensity;
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1);
    }
    const low = census(100, 60, 5, { ...DEFAULT_FIELD, level: 0.42 }).fill;
    const high = census(100, 60, 5, { ...DEFAULT_FIELD, level: 0.58 }).fill;
    expect(low).toBeGreaterThan(high);
  });

  it('draws only with Atlassian Design System palette colours', () => {
    // Blue700 #1868DB, Blue400 #669DF1, Blue300 #8FB8F6, Purple700 #964AC0,
    // Purple400 #C97CF4, Orange300 #FBC828, white.
    const ads = new Set([
      '24,104,219',
      '102,157,241',
      '143,184,246',
      '150,74,192',
      '201,124,244',
      '251,200,40',
      '255,255,255',
    ]);
    for (const pal of Object.values(PALETTES))
      for (const c of [pal.cell, pal.edge, pal.accent, pal.spark]) expect(ads.has(c.join(','))).toBe(true);
  });
});

describe('live field: ticker and annotations never invent numbers', () => {
  it('shows "…" until a value is measured', () => {
    const items = heroTicker({}).join(' | ');
    expect(items).toContain('False-alarm rate …');
    expect(items).toContain('F1 …');
    expect(items).toContain('Open cases …');
    expect(items).not.toMatch(/\d\.\d{3}/);
    for (const a of heroAnnotations()) expect(a.value).not.toMatch(/\d\.\d{3}/);
  });

  it('shows exactly the measured values once known', () => {
    const s = {
      fpr: 0,
      f1: 0.9286,
      probeF1: 0.909,
      scenarios: 260,
      cases: 2,
      pending: 1,
      executed: 0,
      verified: 0,
    };
    const items = heroTicker(s);
    expect(items).toContain('False-alarm rate 0.000');
    expect(items).toContain('F1 0.929');
    expect(items).toContain('Unseen probe F1 0.909');
    expect(items).toContain('Labeled scenarios 260');
    expect(items).toContain('Awaiting review 1');
    expect(heroAnnotations().map((a) => a.value)).toEqual([
      'own rules',
      'no model',
      'checked again',
      'a person',
    ]);
  });

  it('treats non-finite values as not measured', () => {
    expect(heroTicker({ fpr: Number.NaN })).toContain('False-alarm rate …');
  });

  it('rail reports the real mode and queue', () => {
    expect(railStatus('local')).toEqual({ text: 'Engine online · local engine', ok: true });
    const items = railTicker({ mode: 'local', pending: 3, view: 'Courtroom', version: 'v0.1.0' });
    expect(items).toContain('Awaiting review 3');
    expect(items).toContain('View Courtroom');
    expect(items).toContain('Agents draft · people decide');
  });
});
