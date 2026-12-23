import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { edgeInput, mapInput, relations } from '../../src/domain/knowledge';

it('requires distinct endpoints, a human reason and a supported directed relationship', () => {
  const from = randomUUID(), to = randomUUID();
  const edge = { id: randomUUID(), from, to, relation: 'supports', reason: 'Both stations used the same marker.', status: 'accepted', evidence: null };
  for (const relation of relations.options) expect(edgeInput.safeParse({ ...edge, relation }).success).toBe(true);
  for (const edit of [{ to: from }, { reason: '  ' }, { relation: 'proves' }, { origin: 'AI' }, { reason: 'RO_SYNTH_RESTRICTED_9482' }]) {
    expect(edgeInput.safeParse({ ...edge, ...edit }).success).toBe(false);
  }
  expect(edgeInput.parse({ ...edge, from: to, to: from }).from).toBe(to);
});

it('keeps curated map order and rejects repeated members', () => {
  const a = randomUUID(), b = randomUUID();
  const map = { id: randomUUID(), revision: 0, title: 'Station readings', topic: 'Tides', members: [b, a] };
  expect(mapInput.parse(map).members).toEqual([b, a]);
  expect(mapInput.safeParse({ ...map, members: [a, a] }).success).toBe(false);
});
