import { z } from 'zod';
import { restrictedPdfMarkers } from './library';

export const knowledgeLimits = { nodes: 3000, edges: 20000, collections: 1000, members: 64, page: 40, graphPage: 12 } as const;
const id = z.uuidv4();
const revision = z.int().min(0).max(100000);
const text = (max: number) => z.string().max(max).trim().refine(value =>
  !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value) && !restrictedPdfMarkers.some(marker => value.includes(marker)));
export const title = text(160).refine(value => value.length > 0 && !/[\r\n]/.test(value));
export const topic = text(80);
export const body = text(4096);
export const reason = text(1000).refine(v => v.length > 0);
export const relations = z.enum(['supports', 'contradicts', 'implements', 'validates', 'extends', 'raises-question', 'relates-to']);
export const edgeStatus = z.enum(['accepted', 'proposed', 'rejected']);
export const entityKind = z.enum(['concept', 'paper']);
export const entityFilter = z.enum(['all', 'concept', 'paper']);
export const evidenceRef = z.strictObject({ version: id, annotation: id });
export const conceptInput = z.strictObject({ id, revision, title, topic, interpretation: body, evidence: evidenceRef.nullable() });
export const edgeInput = z.strictObject({ id, from: id, to: id, relation: relations, reason, evidence: evidenceRef.nullable(), status: edgeStatus })
  .refine(value => value.from !== value.to);
export const mapInput = z.strictObject({ id, revision, title, topic,
  members: z.array(id).min(1).max(knowledgeLimits.members).refine(ids => new Set(ids).size === ids.length) });
export const matrixFields = ['theme', 'method', 'assumptions', 'findings', 'limitations', 'relevance'] as const;
export const rowInput = z.strictObject({ id, revision, source: id, evidence: evidenceRef.nullable(),
  theme: title, method: body, assumptions: body, findings: body, limitations: body, relevance: body });
export const queryFilter = z.strictObject({ kind: entityFilter, topic, offset: z.int().nonnegative().max(knowledgeLimits.edges) });
export type ConceptInput = z.infer<typeof conceptInput>;
export type EdgeInput = z.infer<typeof edgeInput>;
export type MapInput = z.infer<typeof mapInput>;
export type RowInput = z.infer<typeof rowInput>;
export type EvidenceRef = z.infer<typeof evidenceRef>;
export type Status = z.infer<typeof edgeStatus>;
export type Filter = z.infer<typeof queryFilter>;

export const knowledgeErrors = {
  DENIED: 'Knowledge request unavailable.', STALE: 'This record or workspace changed. Reopen it before saving.',
  DUPLICATE: 'This directed relationship already exists. Open it to review its status.',
  MISSING: 'This reference is missing or archived.', EVIDENCE: 'The original highlight could not be verified.',
  LIMIT: 'The knowledge workspace has reached its size limit.', UNAVAILABLE: 'Could not load or save the knowledge workspace.'
} as const;
export class KnowledgeFault extends Error {
  constructor(readonly code: keyof typeof knowledgeErrors) { super(knowledgeErrors[code]); }
}
