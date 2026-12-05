import type { BrowserWindow } from 'electron';
import { dialog } from 'electron';
import type { ImportProgress, LibraryMethod } from '../contracts/library';
import { libraryRequest, pdfFailure } from '../contracts/library';
import { PdfFault } from '../domain/library';
import { entryURL } from './policy';
import { aborted } from './pdf-files';
import { extractPdf } from './pdf-parser';
import type { WorkspaceService } from './workspace-service';

type Job = { profile: string; abort: AbortController; progress: ImportProgress; result: Promise<unknown> };
export class PdfJobs {
  private receipts = new Map<string, Job>();
  private current: Job | undefined;
  private pickerOpen = false;
  constructor(private readonly win: BrowserWindow, private readonly storage: WorkspaceService, private readonly samples: string,
    private readonly choose: (...args: [BrowserWindow, Electron.OpenDialogOptions]) => Promise<Electron.OpenDialogReturnValue> = (win, opts) => dialog.showOpenDialog(win, opts)) { }
  cancelActive() { this.current?.abort.abort(); }
  revoke() { this.cancelActive(); this.current = undefined; this.receipts.clear(); }
  private async chooseFile(signal: AbortSignal) {
    aborted(signal);
    const choice = this.choose(this.win, {
      title: 'Import PDF', defaultPath: this.samples, filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
      properties: ['openFile', 'dontAddToRecent'],
    });
    this.pickerOpen = true;
    const settled = choice.finally(() => { this.pickerOpen = false; });
    let revoke: () => void = () => {};
    const revoked = new Promise<never>((_resolve, reject) => {
      revoke = () => reject(new PdfFault('CANCELLED'));
      signal.addEventListener('abort', revoke, { once: true });
    });
    try {
      const selected = await Promise.race([settled, revoked]);
      aborted(signal);
      if (selected.canceled || selected.filePaths.length !== 1) throw new PdfFault('CANCELLED');
      return selected.filePaths[0]!;
    } finally {
      signal.removeEventListener('abort', revoke);
    }
  }
  async handle(trusted: boolean, url: string | undefined, method: LibraryMethod, args: unknown[]) {
    if (!trusted || url !== entryURL || args.length !== 1) return pdfFailure('DENIED');
    const input = libraryRequest.safeParse({ method, data: args[0] });
    if (!input.success) return pdfFailure('DENIED');
    try {
      const request = input.data, store = this.storage.libraryStore(request.data.profile);
      if (request.method === 'importPdf' || request.method === 'cancel' || request.method === 'progress') {
        const data = request.data;
        const existing = this.receipts.get(data.operation);
        if (existing && existing.profile !== data.profile) return pdfFailure('STALE');
        if (existing) {
          if (method === 'progress') return { ok: true, data: existing.progress };
          if (method === 'cancel') { existing.abort.abort(); return { ok: true, data: true }; }
          return await existing.result;
        }
        if (method !== 'importPdf') return pdfFailure('STALE');
        if (this.receipts.size >= 4096) return pdfFailure('SESSION_LIMIT');
        if (this.pickerOpen || (this.current && this.current.progress.phase !== 'complete')) return pdfFailure('BUSY');
        const abort = new AbortController();
        const job = { id: data.operation, profile: data.profile, abort, progress: { phase: 'choosing', done: 0, total: 0 } as ImportProgress, result: Promise.resolve(undefined) as Promise<unknown> };
        this.current = job; this.receipts.set(data.operation, job);
        job.result = this.storage.importPdf(async () => {
          const file = await this.chooseFile(abort.signal);
          const result = await store.import(file, abort.signal,
            (file, signal, tick) => extractPdf(this.win.webContents.session, file, signal, tick), p => { job.progress = p; });
          return { ok: true, data: result };
        }).finally(() => { job.progress = { phase: 'complete', done: 1, total: 1 }; });
        return await job.result;
      }
      if (request.method === 'update') return { ok: true, data: store.update(request.data.id, request.data.revision, request.data.metadata) };
      if (request.method === 'archive') return { ok: true, data: store.archive(request.data.id, request.data.revision) };
      if (request.method === 'search') return { ok: true, data: store.search(request.data.query) };
      if (request.method === 'read') return { ok: true, data: store.read(request.data.version, request.data.offset) };
      return { ok: true, data: store.list() };
    } catch (e) { return pdfFailure(e instanceof PdfFault ? e.code : 'UNAVAILABLE'); }
  }
}
