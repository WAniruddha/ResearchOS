import { z } from 'zod';
import { syntheticProfile } from '../domain/workspace';

export const infoChannel = 'researchos:desktop-info';
export const requestSampleChannel = 'researchos:request-sample';
export const inspectSampleChannel = 'researchos:inspect-sample';
export const sampleName = z.enum(['public', 'restricted']);
export const requestSampleArgs = z.tuple([sampleName]);
const handleSchema = z.string().length(36).pipe(z.uuidv4());
export const inspectSampleArgs = z.tuple([handleSchema]);
export type DesktopRequest =
  | { channel: typeof infoChannel }
  | { channel: typeof requestSampleChannel; name: SampleName }
  | { channel: typeof inspectSampleChannel; handle: string };

export function parseDesktopRequest(channel: string, args: unknown[]): DesktopRequest | undefined {
  if (channel === infoChannel && args.length === 0) return { channel };
  if (args.length !== 1 || typeof args[0] !== 'string' || args[0].length > 36) return;
  if (channel === requestSampleChannel) {
    const result = requestSampleArgs.safeParse(args);
    if (result.success) return { channel, name: result.data[0] };
  }
  if (channel === inspectSampleChannel) {
    const result = inspectSampleArgs.safeParse(args);
    if (result.success) return { channel, handle: result.data[0] };
  }
}
export const denied = { ok: false, code: 'DENIED', message: 'Operation unavailable.' } as const;
export const restricted = { ok: false, code: 'RESTRICTED', message: 'Restricted sample blocked. Nothing was imported.' } as const;
const denialSchema = z.strictObject({ ok: z.literal(false), code: z.literal(denied.code), message: z.literal(denied.message) });
const restrictionSchema = z.strictObject({ ok: z.literal(false), code: z.literal(restricted.code), message: z.literal(restricted.message) });
export const buildSchema = z.strictObject({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  revision: z.string().regex(/^[a-f0-9]{40}(-working\.[a-f0-9]{12})?$/),
});
export const infoSchema = buildSchema.extend({ profile: z.literal(syntheticProfile), reviewPage: z.uuidv4().optional() });
export const replySchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data: infoSchema }),
  denialSchema,
]);
export const grantSchema = z.union([
  z.strictObject({ ok: z.literal(true), data: z.strictObject({ handle: handleSchema }) }),
  denialSchema,
  restrictionSchema,
]);
export const inspectionSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data: z.strictObject({ bytes: z.int().min(0).max(65_536) }) }),
  denialSchema,
]);
export type DesktopInfo = z.infer<typeof infoSchema>;
export type InfoReply = z.infer<typeof replySchema>;
export type SampleName = z.infer<typeof sampleName>;
export type GrantReply = z.infer<typeof grantSchema>;
export type InspectionReply = z.infer<typeof inspectionSchema>;

export interface DesktopAPI {
  knowledge?: import('./knowledge').KnowledgeAPI;
  annotations?: import('./annotations').AnnotationAPI;
  library?: import('./library').LibraryAPI;
  editor?: import('./editor').EditorAPI;
  onCloseRequest?: (flush: () => Promise<boolean>) => () => void;
  workspace: import('./pages').WorkspaceAPI;
  getInfo(): Promise<InfoReply>;
  requestSample(name: SampleName): Promise<GrantReply>;
  inspectSample(handle: string): Promise<InspectionReply>;
}
