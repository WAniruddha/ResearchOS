import { z } from 'zod';
import { metadata, pdfErrors, pdfLimits } from '../domain/library';
import { profileId, uuid } from './pages';

const scope = z.strictObject({ profile: profileId });
const operation = scope.extend({ operation: uuid });
const target = scope.extend({ id: uuid, revision: z.int().positive() });
export const libraryRequests = {
  list: scope, importPdf: operation, progress: operation, cancel: operation,
  update: target.extend({ metadata }), archive: target,
  search: scope.extend({ query: z.string().trim().min(1).max(160) }),
  read: scope.extend({ version: uuid, offset: z.int().min(0).max(pdfLimits.bytes - 1) }),
};
const action = <M extends keyof typeof libraryRequests>(method: M) => z.strictObject({ method: z.literal(method), data: libraryRequests[method] });
export const libraryRequest = z.discriminatedUnion('method', [action('list'), action('importPdf'), action('progress'), action('cancel'),
action('update'), action('archive'), action('search'), action('read')]);
export const paper = metadata.extend({
  id: uuid, version: uuid, hash: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.int().min(1).max(pdfLimits.bytes), pages: z.int().min(1).max(pdfLimits.pages), revision: z.int().positive()
});
const hit = z.strictObject({ id: uuid, title: metadata.shape.title, page: z.int().min(1).max(pdfLimits.pages) });
export const importProgress = z.strictObject({ phase: z.enum(['choosing', 'copying', 'extracting', 'complete']), done: z.int().nonnegative(), total: z.int().nonnegative() });
const libraryData = {
  list: z.array(paper).max(pdfLimits.sources), importPdf: z.strictObject({ paper, duplicate: z.boolean() }),
  progress: importProgress, cancel: z.literal(true), update: paper, archive: z.literal(true), search: z.array(hit).max(pdfLimits.hits),
  read: z.instanceof(Uint8Array).refine(b => b.length > 0 && b.length <= pdfLimits.chunk),
};
export type Paper = z.infer<typeof paper>;
export type PaperHit = z.infer<typeof hit>;
export type ImportProgress = z.infer<typeof importProgress>;
export type LibraryMethod = keyof typeof libraryData;
export const methods = Object.keys(libraryData) as LibraryMethod[];
export const pdfFailure = (code: keyof typeof pdfErrors) => ({ ok: false, code, message: pdfErrors[code] } as const);
export type PdfFailure = ReturnType<typeof pdfFailure>;
export const libraryFailure = z.strictObject({ ok: z.literal(false), code: z.enum(Object.keys(pdfErrors) as (keyof typeof pdfErrors)[]), message: z.string().max(100) })
  .refine(x => x.message === pdfErrors[x.code]);
export type LibraryAPI = { [K in LibraryMethod]: (input: z.input<typeof libraryRequests[K]>) =>
  Promise<{ ok: true; data: z.infer<typeof libraryData[K]> } | PdfFailure> };
export function validateLibraryReply<K extends LibraryMethod>(method: K, reply: unknown) {
  return z.union([z.strictObject({ ok: z.literal(true), data: libraryData[method] }), libraryFailure]).safeParse(reply);
}
