import { contextBridge, ipcRenderer } from 'electron';
if (process.isMainFrame && process.sandboxed && process.contextIsolated) contextBridge.exposeInMainWorld('pdfInput',{
  read:()=>ipcRenderer.invoke('pdf:input'),
  page:(index:number,count:number,body:string)=>ipcRenderer.invoke('pdf:page',index,count,body),
  end:(outcome:string)=>ipcRenderer.invoke('pdf:end',outcome),
});
