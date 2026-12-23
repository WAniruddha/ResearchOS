import { contextBridge, ipcRenderer } from 'electron';
if (process.isMainFrame && process.sandboxed && process.contextIsolated) contextBridge.exposeInMainWorld('pdfInput', {
  read: (offset: number) => ipcRenderer.invoke('pdf:input', offset),
  page: (index: number, count: number, body: string, details?: unknown) => ipcRenderer.invoke('pdf:page', index, count, body, details),
  end: (outcome: string) => ipcRenderer.invoke('pdf:end', outcome),
});
