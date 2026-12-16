import { useEffect, useRef, useState } from 'react';
import { AnnotationMode, type PDFDocumentProxy } from 'pdfjs-dist';
import { projectRect, type NoteFields, type Rotation } from '../domain/annotations';
import type { Annotation } from '../contracts/annotations';
import { geometryMatches, mapTextLayer, type SelectablePage } from './pdf-selection';

interface Props {
  doc: PDFDocumentProxy;
  number: number;
  label: string;
  zoom: number;
  turn: Rotation;
  fragments: Annotation['fragments'];
  colour: NoteFields['colour'];
  register: (number: number, page: SelectablePage | null) => void;
}
export function PdfPage({ doc, number, label, zoom, turn, fragments, colour, register }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), layer = useRef<HTMLDivElement>(null);
  const [model, setModel] = useState<SelectablePage | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const element = canvas.current!, host = layer.current!;
    // A detached layer lets an obsolete render finish without changing the replacement page.
    const overlay = document.createElement('div');
    overlay.className = 'pdf-text'; overlay.setAttribute('aria-label', 'Selectable text on page ' + number);
    host.replaceChildren(overlay);
    let live = true, rendering: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;

    setModel(null); setError(false);
    void (async () => {
      const pdfPage = await doc.getPage(number); if (!live) return;
      const rotation = ((pdfPage.rotate + turn) % 360) as Rotation;
      const base = pdfPage.getViewport({ scale: 1, rotation });
      if (![base.width, base.height].every(n => Number.isFinite(n) && n > 0)) throw Error();
      const scale = Math.min(zoom / 100, 4096 / base.width, 4096 / base.height, Math.sqrt(8_000_000 / (base.width * base.height)));
      const viewport = pdfPage.getViewport({ scale, rotation });
      element.width = Math.max(1, Math.ceil(viewport.width)); element.height = Math.max(1, Math.ceil(viewport.height));
      element.style.width = viewport.width + 'px'; element.style.height = viewport.height + 'px';
      // Lay out glyphs once at PDF scale, then magnify the layer. Font rounding stays independent of zoom.
      host.style.transform = 'scale(' + scale + ')';
      rendering = pdfPage.render({ canvas: element, viewport, annotationMode: AnnotationMode.DISABLE });
      await rendering.promise; if (!live) return;
      const page = await mapTextLayer(pdfPage, label, rotation, element, overlay, () => live);
      if (!page || !live) return;
      setModel(page); register(number, page);
    })().catch(() => { if (live) setError(true); });
    return () => { live = false; register(number, null); rendering?.cancel(); overlay.remove(); };
  }, [doc, number, label, zoom, turn, register]);
  const here = fragments.filter(f => f.pageIndex === number - 1);
  const valid = model && here.every(f => geometryMatches(model, f));
  return <div className="reader-page" data-page={number}>
    <p role={error || (model && !valid) ? 'alert' : 'status'}>{error ? 'This page could not be displayed.' :
      !model ? 'Rendering page…' : !valid ? 'Unresolved anchor. The saved highlight could not be placed on this page.' :
        model.text.trim() ? 'Text selection available. Column reading order may vary.' :
          'No selectable text on this page. Scanned pages can be viewed here. OCR is unavailable.'}</p>
    <div className="pdf-sheet">
      <canvas ref={canvas} aria-label={'PDF page ' + number} />
      {valid && here.flatMap(f => f.rects.map((rect, j) => {
        const r = projectRect(rect, model.rotation);
        return <div key={f.id + '-' + j} data-fragment={f.id} aria-hidden="true" className={'annotation-overlay colour-' + colour}
          style={{ left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.width * 100 + '%', height: r.height * 100 + '%' }} />;
      }))}
      <div ref={layer} className="pdf-glyph-scale" />
    </div>
  </div>;
}
