import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { blocksSchema, literalQuery } from '../../src/domain/document';
import { DraftSave } from '../../src/domain/draft-save';

it('interprets operators and punctuation as literal prefix terms', () => {
  expect(literalQuery(' "quartz" OR basalt:* (λ)')).toBe('"quartz"* AND "OR"* AND "basalt"* AND "λ"*');
  expect(literalQuery('""-:*')).toBe('');
});
it('preserves block order and rejects duplicate identities', () => {
  const a = { id: randomUUID(), kind: 'paragraph', runs: [] };
  const b = { ...a, id: randomUUID() };
  expect(blocksSchema.parse([b, a]).map(block => block.id)).toEqual([b.id, a.id]);
  expect(blocksSchema.safeParse([b, b]).success).toBe(false);
});
it('flushes an edit made during a save using the acknowledged revision', async () => {
  const seen: number[] = [];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const writer = new DraftSave(4, async (revision) => {
    seen.push(revision);
    await first;
    return { ok: true, revision: revision + 1 };
  }, () => { });
  writer.edit([]);
  const flush = writer.flush();
  writer.edit([{ id: randomUUID(), kind: 'paragraph', runs: [{ text: 'Latest' }] }]);
  release();
  expect(await flush).toBe(true);
  expect(seen).toEqual([4, 5]);
  expect(writer.revision).toBe(6);
});
