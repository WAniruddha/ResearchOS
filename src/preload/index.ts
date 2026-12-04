import { contextBridge, ipcRenderer } from 'electron';
import { failure, workspaceReply, workspaceRequestSchema, type WorkspaceAPI, type WorkspaceMethod } from '../contracts/pages';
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

async function invokeWorkspace(method: WorkspaceMethod, args: unknown[]) {
  const input = workspaceRequestSchema.safeParse({ method, args });
  if (!input.success) return failure('DENIED');
  try {
    const parsed = workspaceReply.safeParse(await ipcRenderer.invoke('researchos:workspace:' + method, ...input.data.args));
    return parsed.success ? parsed.data : failure('UNAVAILABLE');
  } catch { return failure('UNAVAILABLE'); }
}
const workspace: WorkspaceAPI = {
  listTree: (...args) => invokeWorkspace('listTree',args), createPage: (...args) => invokeWorkspace('createPage',args),
  renamePage: (...args) => invokeWorkspace('renamePage',args), movePage: (...args) => invokeWorkspace('movePage',args),
  archivePage: (...args) => invokeWorkspace('archivePage',args), createBackup: (...args) => invokeWorkspace('createBackup',args),
  restoreBackup: (...args) => invokeWorkspace('restoreBackup',args), selectProfile: (...args) => invokeWorkspace('selectProfile',args),
};
const desktop: DesktopAPI = {
  getInfo: (...args) => invoke(infoChannel, args, replySchema),
  requestSample: (...args) => invoke(requestSampleChannel, args, grantSchema),
  inspectSample: (...args) => invoke(inspectSampleChannel, args, inspectionSchema),
  workspace,
};
if (process.isMainFrame && process.sandboxed && process.contextIsolated) {
  contextBridge.exposeInMainWorld('researchOS', desktop);
}
