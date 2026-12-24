/** Reading one value out of a file, for each kind of file it says it can read. */
import { describe, expect, it } from 'vitest';
import { stepsOf, valueIn } from '../../src/release-cli/read';

const got = (read: string, text: string | null, more: object = {}) => valueIn({ read, ...more }, text);
const value = (v: unknown) => ({ ok: true, value: v });

describe('where a value is', () => {
  it('reads JSON and application settings', () => {
    expect(got('a.json#a.b', '{"a":{"b":"30s"}}')).toEqual(value('30s'));
    expect(got('a.json#a[1]', '{"a":[1,2]}')).toEqual(value(2));
    expect(got('a.json#["x.y"].z', '{"x.y":{"z":true}}')).toEqual(value(true));
  });
  it('reads one Kubernetes object among several', () => {
    const text =
      'kind: Service\nmetadata: {name: api}\n---\nkind: Deployment\nmetadata: {name: api}\nspec: {replicas: 3}\n';
    expect(got('k.yaml#Deployment/api:spec.replicas', text)).toEqual(value(3));
    expect(got('k.yaml#spec.replicas', text)).toMatchObject({
      ok: false,
      why: expect.stringContaining('2 documents'),
    });
    expect(got('k.yaml#Deployment/web:spec.replicas', text)).toMatchObject({ ok: false });
  });
  it('reads a CI workflow, where "on" is a key and not a switch', () => {
    const text = 'on:\n  push:\njobs:\n  deploy:\n    timeout-minutes: 20\n';
    expect(got('.github/workflows/d.yml#jobs.deploy.timeout-minutes', text)).toEqual(value(20));
    expect(got('.github/workflows/d.yml#on.push', text, { as: 'present' })).toEqual(value(true));
  });
  it('asks an OpenAPI file whether a field is there', () => {
    const text = 'components:\n  schemas:\n    Order:\n      properties:\n        total: {type: number}\n';
    const at = 'openapi.yaml#components.schemas.Order.properties.';
    expect(got(`${at}total`, text, { as: 'present' })).toEqual(value(true));
    expect(got(`${at}amount`, text, { as: 'present' })).toEqual(value(false));
  });
  it('keeps a version the way it is written', () => {
    expect(got('a.yaml#v', 'v: 1.10\n')).toEqual(value('1.10'));
    expect(got('a.yaml#v', 'v: 1.5\n')).toEqual(value(1.5));
  });
  it('finds a value in any other text by a pattern, when it is there once', () => {
    const match = '^TTL=(\\S+)$';
    expect(got('.env.example', 'A=1\nTTL=90s\n', { match })).toEqual(value('90s'));
    expect(got('.env.example', 'TTL=1s\nTTL=2s\n', { match })).toMatchObject({ ok: false });
    expect(got('main.tf', 'ttl = 3', { match: 'ttl = \\d' })).toMatchObject({ ok: false });
    expect(got('main.tf', 'ttl = 3')).toMatchObject({ ok: false });
  });
  it('says why, and never guesses', () => {
    expect(got('a.json#b', '{"a":1}')).toEqual({ ok: false, why: 'There is no b in a.json.' });
    expect(got('a.json#a', '{"a":{}}')).toMatchObject({ ok: false });
    expect(got('a.json#a', '{"a":')).toMatchObject({ ok: false });
    expect(got('a.json#a', null)).toEqual({ ok: false, why: 'There is no file a.json.' });
    expect(got('a.json#l[name=x].v', '{"l":[{"name":"x","v":1},{"name":"x","v":2}]}')).toMatchObject({
      ok: false,
    });
    expect(got('a.json#constructor', '{}')).toMatchObject({ ok: false });
    expect(got('a.yaml#a', 'a: &a [*a, *a]\n')).toMatchObject({ ok: false });
    expect(() => stepsOf('a[')).toThrow('cannot be read');
  });
});
