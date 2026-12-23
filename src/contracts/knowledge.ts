import { z } from 'zod';
import { profileId, uuid } from './pages';
import { pageLabel } from '../domain/annotations';
import { body, conceptInput, edgeInput, edgeStatus, entityKind, evidenceRef, knowledgeErrors, knowledgeLimits,
  mapInput, queryFilter, reason, relations, rowInput, title, topic } from '../domain/knowledge';

const scope = z.strictObject({ profile: profileId });
const record = scope.extend({ id: uuid, revision: z.int().positive() });
const paging = z.strictObject({ topic, offset: queryFilter.shape.offset });
export const knowledgeRequests = {
  nodes: scope.extend({ ...queryFilter.shape, search: z.string().max(160) }),
  graph: scope.extend({ ...queryFilter.shape, id: uuid, status: edgeStatus }),
  backlinks: scope.extend({ version: uuid, annotation: uuid.optional(), offset: queryFilter.shape.offset }),
  saveConcept: scope.extend({ concept: conceptInput }), archiveConcept: record,
  addEdge: scope.extend({ edge: edgeInput }), reviewEdge: record.extend({ status: edgeStatus }),
  maps: scope.extend(paging.shape), saveMap: scope.extend({ map: mapInput }),
  matrix: scope.extend(paging.shape), saveRow: scope.extend({ row: rowInput })
};
export type KnowledgeMethod = keyof typeof knowledgeRequests;
const action = <K extends KnowledgeMethod>(method: K) => z.strictObject({ method: z.literal(method), data: knowledgeRequests[method] });
export const knowledgeRequest = z.discriminatedUnion('method', [
  action('nodes'), action('graph'), action('backlinks'), action('saveConcept'), action('archiveConcept'), action('addEdge'),
  action('reviewEdge'), action('maps'), action('saveMap'), action('matrix'), action('saveRow')
]);
export const nodeSummary = z.strictObject({ id: uuid, kind: entityKind, title: z.string().min(1).max(240),
  topic, archived: z.boolean() });
export const evidenceInfo = evidenceRef.extend({ source: uuid, title: z.string().min(1).max(240), quote: z.string().max(402),
  page: z.int().positive().max(512), pageLabel, state: z.enum(['available', 'highlight-deleted', 'paper-archived']) });
const nodeDetail = nodeSummary.extend({ interpretation: body, revision: z.int().positive(),
  version: uuid.nullable(), evidence: evidenceInfo.nullable() });
const edgeInfo = z.strictObject({ id: uuid, from: uuid, to: uuid, other: nodeSummary, relation: relations, reason,
  evidence: evidenceInfo.nullable(), origin: z.literal('human'), status: edgeStatus, revision: z.int().positive() });
export const mapRecord = z.strictObject({ id: uuid, title, topic, revision: z.int().positive(), members: z.array(nodeSummary).max(knowledgeLimits.members) });
export const matrixRecord = rowInput.omit({ evidence: true }).extend({ paper: nodeSummary, evidence: evidenceInfo.nullable() });
const pageOf = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item).max(knowledgeLimits.page), total: z.int().nonnegative() });
const graphResult = z.strictObject({ node: nodeDetail, edges: z.array(edgeInfo).max(knowledgeLimits.graphPage), total: z.int().nonnegative(),
  citations: pageOf(nodeSummary) });
const results = { nodes: pageOf(nodeSummary), graph: graphResult, backlinks: pageOf(nodeSummary), saveConcept: uuid,
  archiveConcept: uuid, addEdge: uuid, reviewEdge: uuid, maps: pageOf(mapRecord), saveMap: uuid, matrix: pageOf(matrixRecord), saveRow: uuid };
export type NodeSummary = z.infer<typeof nodeSummary>;
export type EvidenceInfo = z.infer<typeof evidenceInfo>;
export type EdgeInfo = z.infer<typeof edgeInfo>;
export type GraphResult = z.infer<typeof graphResult>;
export type MapRecord = z.infer<typeof mapRecord>;
export type MatrixRecord = z.infer<typeof matrixRecord>;
export type KnowledgeFailure = ReturnType<typeof knowledgeFailure>;
export const knowledgeFailure = (code: keyof typeof knowledgeErrors) => ({ ok: false, code, message: knowledgeErrors[code] } as const);
const failure = z.strictObject({ ok: z.literal(false), code: z.enum(Object.keys(knowledgeErrors) as (keyof typeof knowledgeErrors)[]),
  message: z.string().max(120) }).refine(v => v.message === knowledgeErrors[v.code]);
export type KnowledgeAPI = { [K in KnowledgeMethod]: (input: z.input<typeof knowledgeRequests[K]>) =>
  Promise<{ ok: true; data: z.infer<typeof results[K]> } | KnowledgeFailure> };
export const knowledgeReply = <K extends KnowledgeMethod>(method: K, value: unknown) =>
  z.union([z.strictObject({ ok: z.literal(true), data: results[method] }), failure]).safeParse(value);
