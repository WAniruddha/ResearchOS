import { z } from 'zod';
import { storageLimits, workspaceErrors, type WorkspaceError } from '../domain/pages';

export const uuid = z.string().length(36).pipe(z.uuidv4());
export const profileId = z.union([z.literal('primary'), uuid]);
export const pageTitle = z.string().max(storageLimits.title).trim().min(1).regex(/^[^\p{Cc}]+$/u);
const rev = z.int().min(1).max(storageLimits.revisions);
const parent = uuid.nullable();
const target = z.strictObject({ profile: profileId, id: uuid, revision: rev });
function action<M extends string, A extends z.ZodType>(method: M, args: A) {
  return z.strictObject({ method: z.literal(method), args });
}
export const workspaceRequestSchema = z.discriminatedUnion('method', [
  action('listTree', z.tuple([])),
  action('createPage', z.tuple([z.strictObject({ profile: profileId, id: uuid, title: pageTitle, parent })])),
  action('renamePage', z.tuple([target.extend({ title: pageTitle })])),
  action('movePage', z.tuple([target.extend({ parent, before: uuid.nullable().optional() })])),
  action('archivePage', z.tuple([target])),
  action('createBackup', z.tuple([profileId])),
  action('restoreBackup', z.tuple([profileId, z.union([uuid, z.literal('damaged-sample')])])),
  action('selectProfile', z.tuple([profileId, profileId])),
]);
export type WorkspaceRequest = z.infer<typeof workspaceRequestSchema>;
export type WorkspaceMethod = WorkspaceRequest['method'];
export const workspaceMethods = workspaceRequestSchema.options.map(option => option.shape.method.value);
export const pageSchema = z.strictObject({ id: uuid, title: pageTitle, parent, revision: rev, sortKey: z.int().nonnegative() });
export type Page = z.infer<typeof pageSchema>;
export const backupInfo = z.strictObject({ id: uuid, created: z.iso.datetime(), pages: z.int().min(0).max(storageLimits.pages) });
const stateSchema = z.strictObject({
  profile: profileId, needsRecovery: z.boolean(), profiles: z.array(profileId).max(storageLimits.profiles),
  backups: z.array(backupInfo).max(storageLimits.backups),
  pages: z.array(pageSchema).max(storageLimits.pages), changed: uuid.nullable(),
});
export type WorkspaceState = z.infer<typeof stateSchema>;
export function failure<C extends WorkspaceError>(code: C) { return { ok: false, code, message: workspaceErrors[code] } as const; }
const errorCodes = Object.keys(workspaceErrors) as [WorkspaceError, ...WorkspaceError[]];
export const workspaceFailure = z.strictObject({ ok: z.literal(false), code: z.enum(errorCodes), message: z.string().max(100) })
  .refine(result => result.message === workspaceErrors[result.code]);
export const workspaceReply = z.union([z.strictObject({ ok: z.literal(true), data: stateSchema }), workspaceFailure]);
export type WorkspaceReply = z.infer<typeof workspaceReply>;
export type WorkspaceAPI = {
  [K in WorkspaceMethod]: (...args: Extract<WorkspaceRequest, { method: K }>['args']) => Promise<WorkspaceReply>;
};
