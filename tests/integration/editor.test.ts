import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';

it('acknowledges the committed block order, indexes edits and refuses stale writes', () => {
  const store = new PageStore(':memory:');
  const id = randomUUID();
  const first = { id: randomUUID(), kind: 'paragraph' as const, runs: [{ text: 'quartz needle' }] };
  const second = { id: randomUUID(), kind: 'heading' as const, level: 2 as const, runs: [{ text: 'Field record' }] };
  try {
    store.create(id, 'Specimen', null);
    expect(store.readDocument(id).blocks).toEqual([]);
    expect(store.saveDocument(id, 1, [first, second])).toBe(2);
    expect(store.search('quartz').map(hit => hit.id)).toEqual([id]);
    expect(store.saveDocument(id, 2, [second])).toBe(3);
    expect(() => store.saveDocument(id, 2, [first])).toThrow('changed');
    expect(store.readDocument(id)).toMatchObject({ revision: 3, blocks: [second] });
    expect(store.search('quartz')).toEqual([]);
    store.archive(id, 3);
    expect(store.search('Field')).toEqual([]);
  } finally { store.close(); }
});

it('moves pages by UUID, rejects descendant cycles and leaves foreign blocks and their index intact', () => {
  const store = new PageStore(':memory:');
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()] as const;
  try {
    store.create(a, 'Parent', null); store.create(b, 'Second', null); store.create(c, 'Child', a);
    store.move(b, 1, null, a);
    expect(store.list().filter(p => !p.parent).map(p => p.id)).toEqual([b, a]);
    const rev = store.readDocument(a).revision;
    expect(() => store.move(a, rev, c)).toThrow('inside itself');
    expect(store.readDocument(a).revision).toBe(rev);
    const block = { id: randomUUID(), kind: 'paragraph' as const, runs: [{ text: 'Distinctive' }, { page: b }] };
    store.saveDocument(a, rev, [block]);
    expect(store.saveDocument(a, rev, [block])).toBe(rev + 1);
    expect(() => store.saveDocument(c, 1, [block])).toThrow();
    expect(store.search('distinctive').map(p => p.id)).toEqual([a]);
    expect(store.readDocument(b).backlinks).toEqual([{ id: a, title: 'Parent' }]);
    store.archive(b, store.readDocument(b).revision);
    expect(store.readDocument(a).blocks).toEqual([block]);
    expect(store.readDocument(c)).toMatchObject({ revision: 1, blocks: [] });
  } finally { store.close(); }
});

it('reordering adjacent siblings changes only the two crossed positions in a full workspace', () => {
  const store = new PageStore(':memory:');
  try {
    const ids = Array.from({ length: 2000 }, () => randomUUID());
    store.db.transaction(() => ids.forEach((id, i) => store.create(id, 'Page ' + i, null)))();
    store.move(ids[1]!, 1, null, ids[0]);
    const rows = store.list();
    expect(rows.slice(0, 3).map(p => p.id)).toEqual([ids[1], ids[0], ids[2]]);
    expect(rows.filter(p => p.revision !== 1)).toHaveLength(2);
  } finally { store.close(); }
});

it('recovers a draft as one atomic new page and replays its acknowledgement', () => {
  const store = new PageStore(':memory:');
  try {
    const id = randomUUID(), blockId = randomUUID();
    const blocks = [{ id: blockId, kind: 'paragraph' as const, runs: [{ text: 'Recovered text' }] }];
    expect(store.copyDocument(id, 'Recovered', blocks)).toBe(2);
    expect(store.copyDocument(id, 'Recovered', blocks)).toBe(2);
    const rejected = randomUUID();
    expect(() => store.copyDocument(rejected, 'Invalid copy', blocks)).toThrow();
    expect(store.list().map(p => p.id)).toEqual([id]);
    expect(store.search('recovered').map(p => p.id)).toEqual([id]);
  } finally { store.close(); }
});
