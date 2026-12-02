import { contextBridge, ipcRenderer } from 'electron';
import { infoChannel, replySchema, type DesktopAPI } from '../contracts/desktop';

// This bundle runs in Electron's sandboxed preload. Only the named, read-only call is public.
const desktop: DesktopAPI = {
  async getInfo() {
    const result = replySchema.safeParse(await ipcRenderer.invoke(infoChannel));
    return result.success ? result.data : { ok: false, code: 'DENIED' };
  },
};
if (process.isMainFrame && process.sandboxed && process.contextIsolated) {
  contextBridge.exposeInMainWorld('researchOS', desktop);
}
