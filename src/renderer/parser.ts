import { AnnotationMode } from 'pdfjs-dist';
import { openPdf } from './pdf-engine';
import { PdfFault, pdfLimits } from '../domain/library';

declare const pdfInput: { read(offset: number): Promise<{ size: number; bytes: Uint8Array }>; page(index: number, count: number, text: string): Promise<boolean>; end(outcome: string): Promise<void> };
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
    let used = 0;
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
      pdf.check();
      const stream = page.streamTextContent().getReader();
      const items: string[] = []; let length = 0;
      for (; ;) {
        const { value, done } = await stream.read(); if (done) break;
        for (const item of value.items) if ('str' in item && item.str) {
          length += item.str.length + 1;
          if (length > pdfLimits.pageText || used + length > pdfLimits.text) { outcome = 'LIMIT'; return; }
          items.push(item.str);
        }
      }
      used += length;
      if (!await pdfInput.page(i, doc.numPages, items.join(' ').replace(/\s+/gu, ' ').trim())) return;
      page.cleanup();
    }
    pdf.check(); outcome = 'OK';
  } catch (error) {
    if ((error instanceof PdfFault && error.code === 'LIMIT') || (error instanceof Error && error.message.includes('Image exceeded maximum allowed size'))) outcome = 'LIMIT';
  } finally { try { await pdf?.close(); } finally { await pdfInput.end(outcome); } }
}
void extract().catch(() => { });
