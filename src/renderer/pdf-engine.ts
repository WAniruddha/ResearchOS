import { getDocument, PDFWorker } from 'pdfjs-dist';

import { PdfFault, pdfLimits } from '../domain/library';

export function openPdf(data: Uint8Array) {
  const base = 'researchos://desktop/';
  const port = new Worker(base + 'pdf.worker.mjs', { type: 'module' });
  // PDF.js 6.5 may resolve a partial operator list before it rejects its read promise.
  // Its dedicated port delivers the stream failure first, including over-limit images.
  let streamFailure: PdfFault | undefined;
  port.addEventListener('message', ({ data }) => {
    if (data?.stream !== 5 || !Number.isInteger(data.streamId) || typeof data.reason?.message !== 'string') return;
    streamFailure = new PdfFault(data.reason.message.includes('Image exceeded maximum allowed size') ? 'LIMIT' : 'INVALID');
  });
  const worker = PDFWorker.create({ port });
  const task = getDocument({
    data, worker, enableXfa: false, stopAtErrors: true, disableRange: true, disableStream: true, disableAutoFetch: true,
    disableFontFace: true, useSystemFonts: false, useWasm: false, useWorkerFetch: true, verbosity: 0,
    cMapUrl: base + 'pdf-assets/cmaps/', cMapPacked: true, standardFontDataUrl: base + 'pdf-assets/standard_fonts/', wasmUrl: base + 'pdf-assets/wasm/',
    maxImageSize: pdfLimits.imagePixels, canvasMaxAreaInBytes: 32 * 1024 * 1024
  });
  return { task, check: () => { if (streamFailure) throw streamFailure; }, close: async () => { try { await task.destroy(); } finally { worker.destroy(); port.terminate(); } } };
}
