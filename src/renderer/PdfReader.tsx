import { useEffect, useRef, useState } from 'react';
import { AnnotationMode, TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
import type { LibraryAPI, Paper } from '../contracts/library';
import { openPdf } from './pdf-engine';

export default function PdfReader({ api, profile, paper, page, onPage }: { api: LibraryAPI; profile: string; paper: Paper; page: number; onPage: (page: number) => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null), [zoom, setZoom] = useState(100);
  const [status, setStatus] = useState('Loading PDF…'), [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true, pdf: ReturnType<typeof openPdf> | undefined;
    setDoc(null); setError(''); setStatus('Loading PDF…');
    void (async () => {
      const bytes = new Uint8Array(paper.bytes);
      for (let offset = 0; offset < bytes.length;) {
        const reply = await api.read({ profile, version: paper.version, offset });
        if (!active) return;
        if (!reply.ok || !reply.data.length || offset + reply.data.length > bytes.length) throw Error();
        bytes.set(reply.data, offset); offset += reply.data.length;
      }
      pdf = openPdf(bytes); const loaded = await pdf.task.promise;
      if (active) setDoc(loaded);
    })().catch(() => { if (active) setError('The original PDF could not be verified or opened.'); });
    return () => { active = false; if (pdf) void pdf.close().catch(() => { }); };
  }, [api, profile, paper.version, paper.bytes]);
  useEffect(() => {
    if (!doc || !canvas.current || !layer.current) return;
    let live = true;
    const element = canvas.current, overlay = layer.current;
    let rendering: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined, text: TextLayer | undefined;
    setError(''); setStatus('Rendering page…');
    void (async () => {
      const pdfPage = await doc.getPage(page); if (!live) return;
      const base = pdfPage.getViewport({ scale: 1 });
      if (![base.width, base.height].every(n => Number.isFinite(n) && n > 0)) throw Error();
      const scale = Math.min(zoom / 100, 4096 / base.width, 4096 / base.height, Math.sqrt(8_000_000 / (base.width * base.height)));
      const viewport = pdfPage.getViewport({ scale });
      element.width = Math.max(1, Math.ceil(viewport.width)); element.height = Math.max(1, Math.ceil(viewport.height));
      overlay.replaceChildren(); overlay.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));
      rendering = pdfPage.render({ canvas: element, viewport, annotationMode: AnnotationMode.DISABLE });
      await rendering.promise; if (!live) return;
      text = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: overlay, viewport });
      await text.render(); if (!live) return;
      setStatus(overlay.textContent?.trim() ? 'Text selection available. Column reading order may vary.' :
        'No selectable text on this page. Scanned pages can be viewed here. OCR is unavailable.');
    })().catch(() => { if (live) setError('This page could not be displayed.'); });
    return () => { live = false; rendering?.cancel(); text?.cancel(); overlay.replaceChildren(); };
  }, [doc, page, zoom]);
  return <section className="reader" aria-label="PDF reader">
    <div className="pdf-controls">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous page</button>
      <label>Page <input aria-label="PDF page" type="number" min="1" max={paper.pages} value={page}
        onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= paper.pages) onPage(n); }} /></label>
      <span>of {paper.pages}</span><button disabled={page >= paper.pages} onClick={() => onPage(page + 1)}>Next page</button>
      <label>Zoom <select aria-label="Zoom" value={zoom} onChange={e => setZoom(Number(e.target.value))}>{[50, 75, 100, 125, 150, 200].map(z => <option key={z} value={z}>{z}%</option>)}</select></label>
    </div>
    {error ? <p role="alert">{error}</p> : <p role="status">{status}</p>}
    <div className="pdf-scroll"><div className="pdf-sheet"><canvas ref={canvas} aria-label={'PDF page ' + page} />
      <div ref={layer} className="pdf-text" aria-label={'Selectable text on page ' + page} /></div></div>
  </section>;
}
