import type { Block } from './document';
import type { WorkspaceError } from './pages';

type Receipt = { ok: true; revision: number } | { ok: false; code: WorkspaceError };
export type SaveStatus = 'Saved' | 'Unsaved' | 'Saving' | 'Error';
export class DraftSave {
  status: SaveStatus = 'Saved';
  error: WorkspaceError | undefined;
  private draft: Block[] | undefined;
  private pending: Promise<boolean> | undefined;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(public revision: number, private write: (revision: number, blocks: Block[]) => Promise<Receipt>,
    private notify: () => void) { }
  edit(blocks: Block[]) {
    this.draft = blocks;
    clearTimeout(this.timer);
    if (this.error) return;
    this.status = 'Unsaved';
    this.notify();
    this.timer = setTimeout(() => { void this.flush(); }, 350);
  }
  flush(retry = false): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.pending) return this.pending;
    if (this.error && !retry) return Promise.resolve(false);
    if (!this.draft) return Promise.resolve(true);
    this.error = undefined;
    this.pending = this.drain().finally(() => { this.pending = undefined; });
    return this.pending;
  }
  overwriteReviewed(revision: number) {
    if (this.error !== 'STALE') return Promise.resolve(false);
    this.revision = revision;
    return this.flush(true);
  }
  private async drain() {
    while (this.draft) {
      const batch = this.draft;
      this.status = 'Saving';
      this.notify();
      let receipt: Receipt;
      try { receipt = await this.write(this.revision, batch); }
      catch { receipt = { ok: false, code: 'UNAVAILABLE' }; }
      if (!receipt.ok) {
        this.status = 'Error';
        this.error = receipt.code;
        this.notify();
        return false;
      }
      this.revision = receipt.revision;
      if (this.draft === batch) this.draft = undefined;
    }
    this.status = 'Saved';
    this.notify();
    return true;
  }
  dispose() { clearTimeout(this.timer); }
}
