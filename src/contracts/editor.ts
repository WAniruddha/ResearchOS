import { z } from 'zod';
import { blocksSchema } from '../domain/document';
import { storageLimits } from '../domain/pages';
import { appZoomLimits } from '../domain/workspace';
import { pageTitle, profileId, uuid, workspaceFailure } from './pages';

const revision = z.int().min(1).max(storageLimits.revisions);
const reference = z.strictObject({ id: uuid, title: pageTitle });
const page = z.strictObject({ profile: profileId, id: uuid });
const theme = z.strictObject({ theme: z.enum(['light', 'dark']) });
const zoomAction = z.enum(['get', 'in', 'out', 'reset']);
export type AppZoomAction = z.infer<typeof zoomAction>;
export const editorRequests = {
  preferences: z.strictObject({}), setTheme: theme,
  appZoom: z.strictObject({ action: zoomAction }),
  read: page,
  copy: page.extend({ title: pageTitle, blocks: blocksSchema }),
  save: page.extend({ revision, blocks: blocksSchema, simulateFailure: z.literal(true).optional() }),
  search: z.strictObject({ profile: profileId, query: z.string().max(160) }),
};
export const editorRequest = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('preferences'), data: editorRequests.preferences }),
  z.strictObject({ method: z.literal('setTheme'), data: editorRequests.setTheme }),
  z.strictObject({ method: z.literal('appZoom'), data: editorRequests.appZoom }),
  z.strictObject({ method: z.literal('copy'), data: editorRequests.copy }),
  z.strictObject({ method: z.literal('read'), data: editorRequests.read }),
  z.strictObject({ method: z.literal('save'), data: editorRequests.save }),
  z.strictObject({ method: z.literal('search'), data: editorRequests.search }),
]);
export const documentSchema = z.strictObject({
  id: uuid, revision, blocks: blocksSchema, backlinks: z.array(reference).max(storageLimits.pages), review: z.boolean(),
});
export type EditorDocument = z.infer<typeof documentSchema>;
function reply<T extends z.ZodType>(data: T) {
  return z.union([z.strictObject({ ok: z.literal(true), data }), workspaceFailure]);
}
export const editorReplies = {
  preferences: reply(theme), setTheme: reply(theme),
  appZoom: reply(z.strictObject({ percent: z.int().min(appZoomLimits.min).max(appZoomLimits.max).multipleOf(appZoomLimits.step) })),
  read: reply(documentSchema), copy: reply(z.strictObject({ revision })),
  save: reply(z.strictObject({ revision })),
  search: reply(z.strictObject({ hits: z.array(reference).max(40) })),
};
export type EditorMethod = keyof typeof editorRequests;
export type EditorAPI = {
  [K in EditorMethod]: (args: z.infer<(typeof editorRequests)[K]>) => Promise<z.infer<(typeof editorReplies)[K]>>;
};
export const flushChannel = 'researchos:flush-before-close';
export const flushedChannel = 'researchos:close-flushed';
