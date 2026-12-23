import Database from 'better-sqlite3';
import { knowledgeFailure, knowledgeRequest, type KnowledgeMethod } from '../contracts/knowledge';
import { KnowledgeFault } from '../domain/knowledge';
import { PdfFault } from '../domain/library';
import { entryURL } from './policy';
import type { WorkspaceService } from './workspace-service';

export function knowledgeCall(storage: WorkspaceService, trusted: boolean, url: string | undefined, method: KnowledgeMethod, args: unknown[]) {
  if (!trusted || url !== entryURL || args.length !== 1) return knowledgeFailure('DENIED');
  const parsed = knowledgeRequest.safeParse({ method, data: args[0] });
  if (!parsed.success) return knowledgeFailure('DENIED');
  const request = parsed.data;
  try {
    const store = storage.libraryStore(request.data.profile).knowledge;
    let data;
    switch (request.method) {
      case 'nodes': data = store.nodes(request.data); break;
      case 'graph': data = store.graph(request.data); break;
      case 'backlinks': data = store.backlinks(request.data.version,request.data.annotation,request.data.offset); break;
      case 'saveConcept': data = store.saveConcept(request.data.concept); break;
      case 'archiveConcept': data = store.archiveConcept(request.data.id,request.data.revision); break;
      case 'addEdge': data = store.addEdge(request.data.edge); break;
      case 'reviewEdge': data = store.reviewEdge(request.data.id,request.data.revision,request.data.status); break;
      case 'maps': data = store.maps(request.data); break;
      case 'saveMap': data = store.saveMap(request.data.map); break;
      case 'matrix': data = store.matrix(request.data); break;
      case 'saveRow': data = store.saveRow(request.data.row); break;
    }
    return { ok: true, data };
  } catch (error) {
    if (error instanceof KnowledgeFault) return knowledgeFailure(error.code);
    if (error instanceof PdfFault && error.code === 'STALE') return knowledgeFailure('STALE');
    if (error instanceof Database.SqliteError && error.code === 'SQLITE_FULL') return knowledgeFailure('LIMIT');
    return knowledgeFailure('UNAVAILABLE');
  }
}
