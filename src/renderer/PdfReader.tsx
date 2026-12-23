import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { type PDFDocumentProxy } from 'pdfjs-dist';
import type { LibraryAPI, Paper } from '../contracts/library';
import { openPdf } from './pdf-engine';

import type { Annotation, AnnotationAPI } from '../contracts/annotations';
import { displayLabel, type Fragment, type Rotation } from '../domain/annotations';
import { fragmentAt, selectedFragments, type SelectablePage } from './pdf-selection';
import { PdfPage } from './PdfPage';
import { AnnotationPane } from './AnnotationPane';

import type { KnowledgeAPI } from '../contracts/knowledge';
import type { KnowledgeTarget } from './KnowledgeLinks';

// Chromium on Linux disables caret movement in a native readOnly textarea.
// Keep its native selection commands while vetoing edits to the extracted text.
function protectPageText(field: HTMLTextAreaElement | null) {
  if (!field) return;
  const preventEdit = (event: Event) => event.preventDefault();
  field.addEventListener('beforeinput', preventEdit);
  return () => field.removeEventListener('beforeinput', preventEdit);
}

export default function PdfReader({ api, annotations, profile, paper, page, onPage, knowledge, openKnowledge, requested }: { requested: string | undefined; knowledge: KnowledgeAPI | undefined; openKnowledge: ((target: KnowledgeTarget) => void) | undefined; api: LibraryAPI; annotations: AnnotationAPI | undefined; profile: string; paper: Paper; page: number; onPage: (page: number) => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null), [zoom, setZoom] = useState(100);
  const [error, setError] = useState(''), [labels, setLabels] = useState<string[] | null>(null);
  const [turn, setTurn] = useState<Rotation>(0), [spread, setSpread] = useState(false);
  const [paneWidth, setPaneWidth] = useState(32);
  const [pages, setPages] = useState(new Map<number, SelectablePage>());
  const [selection, setSelection] = useState<Fragment[]>([]), [selected, setSelected] = useState<Annotation | null>(null);
  const [selectionError, setSelectionError] = useState(''), [target, setTarget] = useState<Annotation['fragments'][number] | null>(null);
  const reader = useRef<HTMLElement>(null);
  const register = useCallback((number: number, model: SelectablePage | null) => {
    setPages(previous => { const next = new Map(previous); if (model) next.set(number, model); else next.delete(number); return next; });
  }, []);
  useEffect(() => {
    let active = true, pdf: ReturnType<typeof openPdf> | undefined;
    setDoc(null); setError('');
    void (async () => {
      const bytes = new Uint8Array(paper.bytes);
      for (let offset = 0; offset < bytes.length;) {
        const reply = await api.read({ profile, version: paper.version, offset });
        if (!active) return;
        if (!reply.ok || !reply.data.length || offset + reply.data.length > bytes.length) throw Error();
        bytes.set(reply.data, offset); offset += reply.data.length;
      }
      pdf = openPdf(bytes); const loaded = await pdf.task.promise;
      const pageLabels = await loaded.getPageLabels();
      if (active) { setDoc(loaded); setLabels(pageLabels); }
    })().catch(() => { if (active) setError('The original PDF could not be verified or opened.'); });
    return () => { active = false; if (pdf) void pdf.close().catch(() => { }); };
  }, [api, profile, paper.version, paper.bytes]);
  useEffect(() => {
    function capture() {
      const native = window.getSelection();
      if (!native || native.isCollapsed) return;
      try {
        const fragments = selectedFragments(native, [...pages.values()].sort((a,b) => a.index-b.index));
        if (fragments.length) { setSelection(fragments); setSelectionError(''); }
      } catch { setSelection([]); setSelectionError('This selection cannot be anchored. Select a shorter passage with visible text.'); }
    }
    document.addEventListener('selectionchange', capture);
    capture();
    return () => document.removeEventListener('selectionchange', capture);
  }, [pages]);
  const clearSelection = useCallback(() => { window.getSelection()?.removeAllRanges(); setSelection([]); setSelectionError(''); }, []);
  const navigate = useCallback((number: number) => { clearSelection(); setTarget(null); onPage(number); }, [clearSelection, onPage]);
  const show = useCallback((annotation: Annotation | null, fragment?: Annotation['fragments'][number]) => {
    setSelected(annotation);
    if (fragment && annotation?.status === 'resolved') {
      navigate(fragment.pageIndex + 1); setTarget(fragment);
    }
  }, [navigate]);
  useEffect(() => {
    if (!target || !pages.has(target.pageIndex + 1)) return;
    reader.current?.querySelector('[data-fragment="' + target.id + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [target, pages, selected]);
  const visible = spread && page < paper.pages ? [page, page + 1] : [page];
  return <section className="reader" aria-label="PDF reader" ref={reader}>
    <div className="pdf-controls">
      <button disabled={page <= 1} onClick={() => navigate(page - 1)}>Previous page</button>
      <label>Page <input aria-label="PDF page" type="number" min="1" max={paper.pages} value={page}
        onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= paper.pages) navigate(n); }} /></label>
      <span>of {paper.pages}{labels?.[page - 1] ? ' · ' + labels[page - 1] : ''}</span>
      <button disabled={page >= paper.pages} onClick={() => navigate(page + 1)}>Next page</button>
      <label>PDF zoom <select aria-label="PDF zoom" value={zoom} onChange={e => { clearSelection(); setZoom(Number(e.target.value)); }}>
        {[50, 75, 100, 125, 150, 200].map(z => <option key={z} value={z}>{z}%</option>)}</select></label>
      <button onClick={() => { clearSelection(); setTurn((turn + 90) % 360 as Rotation); }}>Rotate clockwise</button>
      {paper.pages > 1 && <label><input type="checkbox" checked={spread} onChange={e => { clearSelection(); setSpread(e.target.checked); }} />Show next page</label>}
      {annotations && <label className="pane-width">Notes pane width<input type="range" min="25" max="55" value={paneWidth}
        aria-valuetext={paneWidth + '%'} onChange={e => setPaneWidth(Number(e.target.value))} /></label>}
    </div>
    <div className="reader-split" style={{ '--notes-width': paneWidth + '%' } as CSSProperties}><div className="reader-source">
      {error ? <p role="alert">{error}</p> : !doc ? <p role="status">Loading PDF…</p> :
        <div className="pdf-scroll" tabIndex={0} aria-label="PDF pages">{visible.map(n => <PdfPage key={n}
          doc={doc} number={n} label={displayLabel(labels, n - 1)} zoom={zoom} turn={turn} register={register}
          colour={selected?.colour ?? 'amber'} fragments={selected?.status === 'resolved' ? selected.fragments : []} />)}</div>}
      {annotations && pages.get(page)?.text.trim() && <details className="keyboard-selection"><summary>Keyboard selection</summary>
        <p>Focus the page text and hold Shift with the arrow keys to select a passage. Tab to Save highlight or Add selection to group.</p>
        <label> Select text to highlight on page {page}
          <textarea aria-label={'Select text to highlight on page ' + page} key={page} ref={protectPageText}
            aria-readonly="true" rows={4} value={pages.get(page)!.text} onChange={e => { e.currentTarget.value = pages.get(page)!.text; }} onSelect={e => {
            const field = e.currentTarget, model = pages.get(page);
            if (!model || field.selectionStart === field.selectionEnd) return;
            try { setSelection([fragmentAt(model, field.selectionStart, field.selectionEnd)]); setSelectionError(''); }
            catch { setSelection([]); setSelectionError('Select a shorter passage with visible text.'); }
          }} /></label></details>}
      {selectionError && <p role="alert">{selectionError}</p>}
    </div>
    {annotations && <AnnotationPane api={annotations} knowledge={knowledge} openKnowledge={openKnowledge} requested={requested} profile={profile} paper={paper} selection={selection}
      clearSelection={clearSelection} selected={selected} show={show} />}
    </div>
  </section>;
}
