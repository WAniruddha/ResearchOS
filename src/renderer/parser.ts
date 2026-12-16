import { AnnotationMode } from 'pdfjs-dist';
import { displayLabel, extractRuns, type VerifiedPage, type Fragment, type Rotation } from '../domain/annotations';
import { geometryMatches, mapTextLayer } from './pdf-selection';
import { openPdf } from './pdf-engine';
import { PdfFault, pdfLimits } from '../domain/library';

declare const pdfInput: { read(offset: number): Promise<{ size: number; bytes: Uint8Array; anchors: boolean; verify: Fragment[] }>; page(index: number, count: number, text: string, details?: VerifiedPage): Promise<boolean>; end(outcome: string): Promise<void> };
async function extract() {
  let pdf: ReturnType<typeof openPdf> | undefined;
  let outcome = 'INVALID';
  try {
    const first = await pdfInput.read(0);
    if (!Number.isInteger(first.size) || first.size < 1 || first.size > pdfLimits.bytes) { outcome = 'LIMIT'; return; }
    const input = new Uint8Array(first.size);
    let chunk = first.bytes;
    for (let offset = 0; offset < input.length;) {
      if (!chunk.length || chunk.length > pdfLimits.chunk || chunk.length > input.length - offset) return;
      input.set(chunk, offset); offset += chunk.length;
      if (offset < input.length) chunk = (await pdfInput.read(offset)).bytes;
    }
    pdf = openPdf(input);
    const doc = await pdf.task.promise;
    if (doc.numPages > pdfLimits.pages) { outcome = 'LIMIT'; return; }
    const labels=first.anchors ? await doc.getPageLabels() : null;
    let used = 0, exactUsed = 0;
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
      pdf.check();
      const stream = page.streamTextContent().getReader();
      const items: string[] = [], runs: {str:string;hasEOL:boolean}[] = []; let length = 0, exactLength=0;
      for (; ;) {
        const { value, done } = await stream.read(); if (done) break;
        for (const item of value.items) if ('str' in item) {
          if (first.anchors && (item.str || item.hasEOL)) {
            exactLength+=item.str.length+Number(item.hasEOL);
            if (exactLength>pdfLimits.pageText || exactUsed+exactLength>pdfLimits.text) { outcome='LIMIT'; return; }
            runs.push(item);
          }
          if (!item.str) continue;
          length += item.str.length + 1;
          if (length > pdfLimits.pageText || used + length > pdfLimits.text) { outcome = 'LIMIT'; return; }
          items.push(item.str);
        }
      }
      used += length; exactUsed+=exactLength;
      const details=first.anchors ? {text:extractRuns(runs).text,label:displayLabel(labels,i),rotation:page.rotate as VerifiedPage['rotation']} : undefined;
      const fragments = first.verify.filter(f => f.pageIndex === i);
      if (fragments.length) {
        const sheet = document.createElement('div'), layer = document.createElement('div');
        const viewport = page.getViewport({ scale: 1 });
        sheet.className = 'pdf-sheet'; layer.className = 'pdf-text';
        sheet.style.width = viewport.width + 'px'; sheet.style.height = viewport.height + 'px';
        document.body.append(sheet); sheet.append(layer);
        try {
          const model = await mapTextLayer(page, details!.label, page.rotate as Rotation, sheet, layer, () => true);
          if (!model || fragments.some(f => !geometryMatches(model, f))) { outcome = 'ANCHOR'; return; }
        } finally { sheet.remove(); }
      }
      if (!await pdfInput.page(i, doc.numPages, items.join(' ').replace(/\s+/gu, ' ').trim(),details)) return;
      page.cleanup();
    }
    pdf.check(); outcome = first.verify.some(f => f.pageIndex >= doc.numPages) ? 'ANCHOR' : 'OK';
  } catch (error) {
    if ((error instanceof PdfFault && error.code === 'LIMIT') || (error instanceof Error && error.message.includes('Image exceeded maximum allowed size'))) outcome = 'LIMIT';
  } finally { try { await pdf?.close(); } finally { await pdfInput.end(outcome); } }
}
void extract().catch(() => { });
