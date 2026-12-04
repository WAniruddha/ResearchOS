import { contextBridge, ipcRenderer } from 'electron';
import type { z } from 'zod';
import {
  denied, grantSchema, infoChannel, inspectSampleChannel, inspectionSchema,
  parseDesktopRequest, replySchema, requestSampleChannel, type DesktopAPI,
} from '../contracts/desktop';

async function invoke<T>(channel: string, args: unknown[], schema: z.ZodType<T>) {
  if (!parseDesktopRequest(channel, args)) return denied;
  try {
    const reply = schema.safeParse(await ipcRenderer.invoke(channel, ...args));
    return reply.success ? reply.data : denied;
  } catch { return denied; }
}

const desktop: DesktopAPI = {
  getInfo: (...args) => invoke(infoChannel, args, replySchema),
  requestSample: (...args) => invoke(requestSampleChannel, args, grantSchema),
  inspectSample: (...args) => invoke(inspectSampleChannel, args, inspectionSchema),
};
if (process.isMainFrame && process.sandboxed && process.contextIsolated) {
  contextBridge.exposeInMainWorld('researchOS', desktop);
}
