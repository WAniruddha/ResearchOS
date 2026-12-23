import { z } from 'zod';
import { annotationLimits, annotationOrder, fragmentSchema, noteFields, pageLabel, sourceHash } from '../domain/annotations';
import { libraryFailure } from './library';
import { profileId, uuid } from './pages';

const source = z.strictObject({ profile: profileId, version: uuid });
const target = source.extend({ id: uuid });
const offset = z.int().min(0).max(annotationLimits.profileFragments);
export const annotationRequests = {
  list: source.extend({ order: annotationOrder, offset: z.union([offset, z.literal('last-note'), z.strictObject({ annotation: uuid })]) }),
  move: target.extend({ position: z.int().positive(), direction: z.enum(['earlier', 'later']) }),
  create: target.extend({ hash: sourceHash, fragments: z.array(fragmentSchema).min(1).max(annotationLimits.fragments), ...noteFields.shape }),
  resolve: target, updateNote: target.extend({ revision: z.int().positive(), ...noteFields.shape }),
  remove: target.extend({ revision: z.int().positive() }), exportEvidence: target,
};
const action = <K extends keyof typeof annotationRequests>(method: K) => z.strictObject({ method: z.literal(method), data: annotationRequests[method] });
export const annotationRequest = z.discriminatedUnion('method', [action('list'), action('create'), action('resolve'), action('updateNote'), action('remove'), action('move'), action('exportEvidence')]);
export type CreateAnnotation = Omit<z.infer<typeof annotationRequests.create>, 'profile'>;
export const summarySchema = z.strictObject({
  id: uuid, pageLabel, preview: z.string().max(160), count: z.int().min(1).max(annotationLimits.fragments),
  notePreview: noteFields.shape.note.max(annotationLimits.notePreview * 2 + 1),
  label: noteFields.shape.label, colour: noteFields.shape.colour, createdAt: z.iso.datetime(), position: z.int().positive()
});
export type AnnotationSummary = z.infer<typeof summarySchema>;
export const savedFragment = fragmentSchema.extend({ id: uuid });
export const annotationSchema = z.strictObject({
  id: uuid, version: uuid, hash: sourceHash, extraction: z.string().max(80),
  createdAt: z.iso.datetime(), revision: z.int().positive(), ...noteFields.shape,
  fragments: z.array(savedFragment).min(1).max(annotationLimits.fragments), status: z.enum(['resolved', 'unresolved', 'hash-mismatch', 'missing-original'])
});
export type Annotation = z.infer<typeof annotationSchema>;
const data = {
  list: z.strictObject({ items: z.array(summarySchema).max(annotationLimits.pageSize), total: z.int().nonnegative().max(annotationLimits.profileFragments),
    resume: z.strictObject({ offset, annotation: annotationSchema }).optional() }),
  create: uuid, resolve: annotationSchema, updateNote: z.int().positive(), remove: z.literal(true), move: z.literal(true), exportEvidence: z.enum(['exported', 'cancelled'])
};
export type AnnotationMethod = keyof typeof annotationRequests;
export type AnnotationAPI = { [K in AnnotationMethod]: (input: z.input<typeof annotationRequests[K]>) =>
  Promise<{ ok: true; data: z.infer<typeof data[K]> } | z.infer<typeof libraryFailure>> };
export const annotationReply = <K extends AnnotationMethod>(method: K, value: unknown) =>
  z.union([z.strictObject({ ok: z.literal(true), data: data[method] }), libraryFailure]).safeParse(value);
