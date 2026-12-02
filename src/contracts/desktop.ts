import { z } from 'zod';
import { syntheticProfile } from '../domain/workspace';

export const infoChannel = 'researchos:desktop-info';
export const infoArgs = z.tuple([]);
export const buildSchema = z.strictObject({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  revision: z.string().regex(/^[a-f0-9]{40}(-working\.[a-f0-9]{12})?$/),
});
export const infoSchema = buildSchema.extend({ profile: z.literal(syntheticProfile) });
export const replySchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data: infoSchema }),
  z.strictObject({ ok: z.literal(false), code: z.literal('DENIED') }),
]);
export type DesktopInfo = z.infer<typeof infoSchema>;
export type InfoReply = z.infer<typeof replySchema>;

export interface DesktopAPI {
  getInfo(): Promise<InfoReply>;
}
