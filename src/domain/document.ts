import { z } from 'zod';

const id = z.uuidv4();
const text = z.string().max(16_384);
const run = z.union([
  z.strictObject({ text: text.min(1), bold: z.literal(true).optional(), italic: z.literal(true).optional() }),
  z.strictObject({ page: id }),
]);
const line = z.strictObject({ id, runs: z.array(run).max(1024) });
export const blockSchema = z.union([
  line.extend({ kind: z.enum(['paragraph', 'bullet', 'numbered', 'quote']) }),
  z.strictObject({ id, kind: z.enum(['code', 'equation']), runs: z.array(z.strictObject({ text: text.min(1) })).max(1024) }),
  line.extend({ kind: z.literal('heading'), level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  line.extend({ kind: z.literal('task'), state: z.enum(['todo', 'doing', 'done']) }),
  z.strictObject({ id, kind: z.literal('table'), rows: z.array(z.array(text).min(1).max(12)).min(1).max(40) })
    .refine(block => block.rows.every(row => row.length === block.rows[0]!.length)),
]);
export type Block = z.infer<typeof blockSchema>;
export type Run = z.infer<typeof run>;
export const blocksSchema = z.array(blockSchema).max(512)
  .refine(blocks => new Set(blocks.map(b => b.id)).size === blocks.length, 'Duplicate block ID')
  .refine(blocks => JSON.stringify(blocks).length <= 262144, 'Page too large');

export function blockText(block: Block) {
  return block.kind === 'table' ? block.rows.map(row => row.join(' ')).join('\n')
    : block.runs.map(part => 'text' in part ? part.text : ' ').join('');
}
export function linkTargets(block: Block): string[] {
  return block.kind === 'table' ? [] : [...new Set(block.runs.flatMap(run => 'page' in run ? [run.page] : []))];
}
export function literalQuery(query: string) {
  return (query.slice(0, 160).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 12).map(word => '"' + word + '"*').join(' AND ');
}
