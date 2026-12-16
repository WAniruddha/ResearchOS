import { createHash } from 'node:crypto';
import { dialog, type BrowserWindow } from 'electron';
import { annotationRequest, type AnnotationMethod } from '../contracts/annotations';
import { pdfFailure } from '../contracts/library';
import type { VerifiedPage } from '../domain/annotations';
import { PdfFault } from '../domain/library';
import { extractPdf } from './pdf-parser';
import { entryURL } from './policy';
import type { WorkspaceService } from './workspace-service';

export class AnnotationJobs {
  private life = new AbortController();
  private readonly verifiedSelections = new Set<string>();
  constructor(private readonly window: BrowserWindow, private readonly storage: WorkspaceService) { }
  revoke() { this.life.abort(); this.verifiedSelections.clear(); this.life = new AbortController(); }
  async handle(trusted: boolean, url: string | undefined, method: AnnotationMethod, args: unknown[]) {
    if (!trusted || url !== entryURL || args.length !== 1) return pdfFailure('DENIED');
    const input = annotationRequest.safeParse({ method, data: args[0] });
    if (!input.success) return pdfFailure('DENIED');
    try {
      const request = input.data, { profile, version } = request.data;
      const store = this.storage.libraryStore(profile).annotations, signal = this.life.signal;
      switch (request.method) {
        case 'list': return { ok: true, data: store.list(version, request.data.order, request.data.offset) };
        case 'move': return { ok: true, data: store.move(version, request.data.id, request.data.position, request.data.direction) };
        case 'resolve': return { ok: true, data: store.resolve(version, request.data.id) };
        case 'create': {
          const { fragments, hash } = request.data;
          const key = createHash('sha256').update(JSON.stringify([profile, version, hash, fragments])).digest('hex');
          if (!this.verifiedSelections.has(key)) {
            await this.storage.importPdf(async () => {
              const file = store.original(version);
              if (file.hash !== hash) throw new PdfFault('SOURCE');
              if (store.hasPages(version)) {
                await extractPdf(this.window.webContents.session, file, signal, () => { }, undefined, fragments);
              } else {
                await store.prepare(version, async original => {
                  const pages: VerifiedPage[] = [];
                  await extractPdf(this.window.webContents.session, original, signal, () => { }, p => pages.push(p), fragments);
                  if (signal.aborted) throw new PdfFault('CANCELLED');
                  return pages;
                });
              }
            });
            if (signal.aborted) throw new PdfFault('CANCELLED');
            if (this.verifiedSelections.size >= 512) this.verifiedSelections.clear();
            this.verifiedSelections.add(key);
          }
          if (signal.aborted) throw new PdfFault('CANCELLED');
          return { ok: true, data: this.storage.libraryStore(profile).annotations.create(request.data) };
        }
        case 'updateNote': {
          const { id, revision, note, label, colour } = request.data;
          return { ok: true, data: store.updateNote(version, id, revision, { note, label, colour }) };
        }
        case 'remove': return { ok: true, data: store.remove(version, request.data.id, request.data.revision) };
        case 'exportEvidence': {
          const choice = await dialog.showOpenDialog(this.window, { title: 'Choose an evidence export folder', properties: ['openDirectory', 'dontAddToRecent'] });
          if (signal.aborted || choice.canceled || choice.filePaths.length !== 1) return { ok: true, data: 'cancelled' };
          const current = this.storage.libraryStore(profile).annotations;
          const record = current.resolve(version, request.data.id);
          if (record.status !== 'resolved') throw new PdfFault(record.status === 'unresolved' ? 'ANCHOR' : 'SOURCE');
          await this.storage.importPdf(() => extractPdf(this.window.webContents.session, current.original(version), signal, () => { }, undefined, record.fragments));
          if (signal.aborted) throw new PdfFault('CANCELLED');
          this.storage.libraryStore(profile).annotations.exportTo(version, request.data.id, choice.filePaths[0]!);
          return { ok: true, data: 'exported' };
        }
      }
    } catch (error) { return pdfFailure(error instanceof PdfFault ? error.code : 'UNAVAILABLE'); }
  }
}
