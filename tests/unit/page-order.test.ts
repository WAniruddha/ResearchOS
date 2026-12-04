import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { workspaceRequestSchema } from '../../src/contracts/pages';

it('orders siblings, rejects cycles and stale revisions, and preserves archived references', () => {
  const db = new PageStore(':memory:');
  const [root, second, child] = [randomUUID(), randomUUID(), randomUUID()] as const;
  try {
    db.create(root, 'One', null); db.create(second, 'Two', null); db.create(child, 'Child', root);
    expect(db.list().map(p => p.id)).toEqual([root, second, child]);
    expect(() => db.move(root, 1, child)).toThrow('children');
    expect(() => db.archive(root, 1)).toThrow('child pages');
    db.move(child, 1, null);
    expect(db.list().map(p => [p.id, p.sortKey])).toEqual([[root, 0], [second, 1], [child, 2]]);
    expect(() => db.rename(child, 1, 'Stale')).toThrow('changed');
    db.archive(child, 2);
    expect(db.list().map(p => p.id)).toEqual([root, second]);
    expect(db.db.prepare('SELECT revision FROM revisions WHERE page_id=? ORDER BY revision').pluck().all(child)).toEqual([1, 2, 3]);
    expect(db.db.prepare('SELECT archived_at,ai_eligible FROM pages WHERE id=?').get(child)).toEqual({ archived_at: expect.any(String), ai_eligible: 0 });
  } finally { db.close(); }
});
it('bounds titles and IDs and refuses unknown method arguments', () => {
  const payload = { profile: 'primary', id: randomUUID(), title: ' Valid title ', parent: null };
  expect(workspaceRequestSchema.parse({ method: 'createPage', args: [payload] }).args[0]).toMatchObject({ title: 'Valid title' });
  for (const change of [{ id: 'file' }, { profile: 'live' }, { title: ' ' }, { title: 'x'.repeat(161) }, { path: 'other' }]) {
    expect(workspaceRequestSchema.safeParse({ method: 'createPage', args: [{ ...payload, ...change }] }).success).toBe(false);
  }
});

