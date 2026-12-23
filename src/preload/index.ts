import { knowledgeFailure, knowledgeRequests, knowledgeReply, type KnowledgeAPI, type KnowledgeMethod } from '../contracts/knowledge';
import { annotationRequests, annotationReply, type AnnotationAPI, type AnnotationMethod } from '../contracts/annotations';
import { contextBridge, ipcRenderer } from 'electron';
import { failure, workspaceReply, workspaceRequestSchema, type WorkspaceAPI, type WorkspaceMethod } from '../contracts/pages';
import { editorReplies, editorRequests, flushChannel, flushedChannel, type EditorAPI, type EditorMethod } from '../contracts/editor';
import { libraryRequests, validateLibraryReply, pdfFailure, type LibraryAPI, type LibraryMethod } from '../contracts/library';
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
function editorCall<K extends EditorMethod>(method: K): EditorAPI[K] {
  const call = async (...args: unknown[]) => {
    if (args.length !== 1 || !editorRequests[method].safeParse(args[0]).success) return failure('DENIED');
    try {
      const parsed = editorReplies[method].safeParse(await ipcRenderer.invoke('researchos:editor:' + method, args[0]));
      return parsed.success ? parsed.data : failure('UNAVAILABLE');
    } catch { return failure('UNAVAILABLE'); }
  };
  return call as EditorAPI[K];
}
function libraryCall<K extends LibraryMethod>(method:K):LibraryAPI[K] {
  const call=async (...args:unknown[])=>{
    if (args.length!==1 || !libraryRequests[method].safeParse(args[0]).success) return pdfFailure('DENIED');
    try {
      const reply=validateLibraryReply(method,await ipcRenderer.invoke('researchos:library:'+method,args[0]));
      return reply.success ? reply.data : pdfFailure('UNAVAILABLE');
    } catch {return pdfFailure('UNAVAILABLE');}
  };return call as LibraryAPI[K];
}
function annotationCall<K extends AnnotationMethod>(method:K): AnnotationAPI[K] {
  const invoke=async (...args:unknown[])=>{
    if (args.length!==1 || !annotationRequests[method].safeParse(args[0]).success) return pdfFailure('DENIED');
    try {
      const result=annotationReply(method,await ipcRenderer.invoke('researchos:annotations:'+method,args[0]));
      return result.success ? result.data : pdfFailure('UNAVAILABLE');
    } catch { return pdfFailure('UNAVAILABLE'); }
  };
  return invoke as AnnotationAPI[K];
}
function knowledgeCall<K extends KnowledgeMethod>(method: K): KnowledgeAPI[K] {
  const call = async (...args: unknown[]) => {
    if (args.length !== 1 || !knowledgeRequests[method].safeParse(args[0]).success) return knowledgeFailure('DENIED');
    try {
      const reply = knowledgeReply(method, await ipcRenderer.invoke('researchos:knowledge:' + method, args[0]));
      return reply.success ? reply.data : knowledgeFailure('UNAVAILABLE');
    } catch { return knowledgeFailure('UNAVAILABLE'); }
  };
  return call as KnowledgeAPI[K];
}
let beforeClose = async () => true;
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
  editor: { copy: editorCall('copy'), preferences: editorCall('preferences'), setTheme: editorCall('setTheme'), appZoom: editorCall('appZoom'), read: editorCall('read'), save: editorCall('save'), search: editorCall('search') },
  knowledge: {
    nodes: knowledgeCall('nodes'), graph: knowledgeCall('graph'), backlinks: knowledgeCall('backlinks'),
    saveConcept: knowledgeCall('saveConcept'), archiveConcept: knowledgeCall('archiveConcept'), addEdge: knowledgeCall('addEdge'),
    reviewEdge: knowledgeCall('reviewEdge'), maps: knowledgeCall('maps'), saveMap: knowledgeCall('saveMap'),
    matrix: knowledgeCall('matrix'), saveRow: knowledgeCall('saveRow')
  },
  annotations:{ list:annotationCall('list'),create:annotationCall('create'),resolve:annotationCall('resolve'),move:annotationCall('move'),
    updateNote:annotationCall('updateNote'),remove:annotationCall('remove'),exportEvidence:annotationCall('exportEvidence') },
  library:{list:libraryCall('list'),importPdf:libraryCall('importPdf'),progress:libraryCall('progress'),cancel:libraryCall('cancel'),
    update:libraryCall('update'),archive:libraryCall('archive'),search:libraryCall('search'),read:libraryCall('read')},
  onCloseRequest: callback => {
    beforeClose = callback;
    return () => { if (beforeClose === callback) beforeClose = async () => true; };
  },
};
if (process.isMainFrame && process.sandboxed && process.contextIsolated) {
  ipcRenderer.on(flushChannel, (_event, token: unknown) => {
    if (typeof token === 'string' && token.length === 36) {
      void Promise.resolve().then(() => beforeClose()).then(
        ok => ipcRenderer.send(flushedChannel, token, ok === true),
        () => ipcRenderer.send(flushedChannel, token, false),
      );
    }
  });
  contextBridge.exposeInMainWorld('researchOS', desktop);
}
