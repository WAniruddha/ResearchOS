import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { KnowledgeTarget, PaperTarget } from './KnowledgeLinks';
import type { DesktopAPI } from '../contracts/desktop';
import type { ImportProgress, LibraryAPI, Paper, PaperHit } from '../contracts/library';
import { metadata, type Metadata } from '../domain/library';
import './library.css';
const PdfReader = lazy(() => import('./PdfReader'));

function PaperMetadata({ paper, save }: { paper: Paper; save: (value: Metadata) => Promise<void> }) {
  const [title, setTitle] = useState(paper.title), [authors, setAuthors] = useState(paper.authors.join('\n'));
  const [year, setYear] = useState(paper.year?.toString() ?? ''), [doi, setDoi] = useState(paper.doi ?? '');
  const [reading, setReading] = useState(paper.reading), [verification, setVerification] = useState(paper.verification);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <form className="paper-form" onSubmit={async e => {
    e.preventDefault();
    const m = metadata.safeParse({ title, authors: authors.split('\n').map(a => a.trim()).filter(Boolean), year: year ? Number(year) : null, doi: doi.trim() || null, reading, verification });
    if (!m.success) { setError('Check the title, authors, year and DOI before saving.'); return; }
    setBusy(true); setError(''); try { await save(m.data); } finally { setBusy(false); }
  }}>
    <label>Title<input value={title} maxLength={240} required onChange={e => setTitle(e.target.value)} /></label>
    <label>Authors (one per line)<textarea value={authors} maxLength={3872} rows={2} onChange={e => setAuthors(e.target.value)} /></label>
    <label>Year<input type="number" min="1" max="9999" value={year} onChange={e => setYear(e.target.value)} /></label>
    <label>DOI<input value={doi} maxLength={240} placeholder="10.1234/example" onChange={e => setDoi(e.target.value)} /></label>
    <label>Reading status<select aria-label="Reading status" value={reading} onChange={e => setReading(e.target.value as Metadata['reading'])}>
      <option value="unread">Unread</option><option value="reading">Reading</option><option value="read">Read</option></select></label>
    <label>Verification<select aria-label="Verification" value={verification} onChange={e => setVerification(e.target.value as Metadata['verification'])}>
      <option value="unverified">Unverified</option><option value="verified">Verified</option></select></label>
    {error && <p role="alert">{error}</p>}<button disabled={busy}>Save metadata</button>
  </form>;
}
export function Library({ desktop, requested, openKnowledge }: { desktop: DesktopAPI | undefined; requested: PaperTarget | null; openKnowledge?: (target: KnowledgeTarget) => void }) {
  const api = desktop?.library;
  const [profile, setProfile] = useState(''), [papers, setPapers] = useState<Paper[]>([]), [selected, setSelected] = useState('');
  const [sourceRequest,setSourceRequest] = useState<PaperTarget | null>(null);
  const [page, setPage] = useState(1), [recover, setRecover] = useState(0);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [operation, setOperation] = useState(''), [progress, setProgress] = useState<ImportProgress | null>(null);
  const [query, setQuery] = useState(''), [hits, setHits] = useState<PaperHit[]>([]), [refresh, setRefresh] = useState(0);
  const active = useRef(true), pending = useRef<{ api: LibraryAPI; profile: string; operation: string; cancelledFromLibrary: boolean } | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; const job = pending.current; if (job) void job.api.cancel({ profile: job.profile, operation: job.operation }); }; }, []);
  useEffect(() => {
    if (!api || !desktop) return;
    let live = true;
    void (async () => {
      const state = await desktop.workspace.listTree(); if (!live) return;
      if (!state.ok || state.data.needsRecovery) throw Error();
      const p = state.data.profile, reply = await api.list({ profile: p }); if (!live) return;
      if (!reply.ok) throw Error();
      setProfile(p); setPapers(reply.data); setError('');
    })().catch(() => { if (live) setError('The library could not be loaded.'); });
    return () => { live = false; };
  }, [desktop, api, recover]);
  useEffect(() => { if (requested) { setSourceRequest(requested); setSelected(requested.id); setPage(requested.page); } }, [requested]);
  useEffect(() => {
    let live = true; setHits([]);
    if (api && profile && query.trim()) void api.search({ profile, query }).then(r => { if (live) { if (r.ok) setHits(r.data); else setError(r.message); } });
    return () => { live = false; };
  }, [api, profile, query, refresh]);
  useEffect(() => {
    if (!api || !operation) return;
    const id = setInterval(() => { void api.progress({ profile, operation }).then(r => { if (active.current && pending.current?.operation === operation && r.ok) setProgress(r.data); }); }, 120);
    return () => clearInterval(id);
  }, [api, profile, operation]);
  function remember(p: Paper) { setPapers(old => [...old.filter(x => x.id !== p.id), p].sort((a, b) => a.title.localeCompare(b.title))); setRefresh(n => n + 1); }
  async function choose() {
    if (!api || !profile || pending.current) return;
    const id = crypto.randomUUID();
    const job = { api, profile, operation: id, cancelledFromLibrary: false };
    pending.current = job; setOperation(id); setProgress(null); setError(''); setMessage('');
    try {
      const r = await api.importPdf({ profile, operation: id }); if (!active.current) return;
      if (!r.ok) {
        if (r.code === 'CANCELLED') {
          setMessage(job.cancelledFromLibrary ? r.message : r.message + ' To try again, click a PDF once, then choose Open or Select.');
        } else setError(r.message);
        return;
      }
      remember(r.data.paper); setMessage(r.data.duplicate ? 'Duplicate PDF. The existing paper and its metadata were kept.' : 'PDF imported and indexed.');
    } catch { if (active.current) setError('Import could not finish.'); }
    finally { pending.current = null; if (active.current) { setOperation(''); setProgress(null); } }
  }
  function cancelImport() {
    const job = pending.current;
    if (!job) return;
    job.cancelledFromLibrary = true;
    void job.api.cancel({ profile: job.profile, operation: job.operation });
  }
  const current = papers.find(p => p.id === selected);
  function open(id: string, page: number) { setSourceRequest(null); setSelected(id); setPage(page); setError(''); setMessage(''); }
  return <section className="library" aria-label="Paper library">
    <div className="library-bar"><button disabled={!profile || !!operation} onClick={() => void choose()}>Import PDF</button>
      <label>Find in library<input type="search" maxLength={160} placeholder="Title or PDF text" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
    {operation && <div role="status">{progress?.phase === 'extracting' ? 'Extracting pages' : 'Importing PDF'} {progress && progress.total > 0 && <progress value={progress.done} max={progress.total} />}
      <button onClick={cancelImport}>Cancel import</button></div>}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error} <button onClick={() => setRecover(n => n + 1)}>Reload library</button></p>}
    {query.trim() && <section aria-label="Library search results">{hits.length ? hits.map(h => <button key={h.id + h.page} onClick={() => open(h.id, h.page)}>{h.title} · page {h.page}</button>) : <p>No matching papers</p>}</section>}
    {papers.length ? <div className="papers-wrap"><table><caption>Papers</caption><thead><tr><th>Title</th><th>Authors</th><th>Year</th><th>Reading</th><th>Verification</th></tr></thead>
      <tbody>{papers.map(p => <tr key={p.id}><td><button onClick={() => open(p.id, 1)}>{p.title}</button></td><td>{p.authors.join(', ') || '—'}</td><td>{p.year ?? '—'}</td><td>{p.reading}</td><td>{p.verification}</td></tr>)}</tbody></table></div> :
      <div className="library-empty"><h2>No papers yet</h2><p>Import a PDF to read it and search its pages offline.</p></div>}
    {sourceRequest?.version && profile && current?.version !== sourceRequest.version && <p role="alert">This source version is missing or archived.</p>}
    {current && api && (!sourceRequest?.version || current.version === sourceRequest.version) && <article className="paper-detail"><h2>{current.title}</h2>
      <details><summary>Paper metadata</summary><PaperMetadata key={current.id + ':' + current.revision} paper={current} save={async m => {
        const r = await api.update({ profile, id: current.id, revision: current.revision, metadata: m });
        if (r.ok) { remember(r.data); setError(''); setMessage('Metadata saved.'); } else setError(r.message);
      }} /><p>Archiving removes this paper from the library and search. Its original and history are retained. Knowledge links will show the paper as archived.</p><button onClick={async () => {
        const r = await api.archive({ profile, id: current.id, revision: current.revision });
        if (r.ok) { setPapers(old => old.filter(p => p.id !== current.id)); setSelected(''); setRefresh(n => n + 1); setMessage('Paper archived.'); } else setError(r.message);
      }}>Archive paper</button></details>
      <Suspense fallback={<p role="status">Opening reader…</p>}><PdfReader key={current.version + (sourceRequest?.annotation ?? '')} knowledge={desktop?.knowledge} openKnowledge={openKnowledge} requested={sourceRequest?.annotation} api={api} annotations={desktop?.annotations} profile={profile} paper={current} page={page} onPage={setPage} /></Suspense>
    </article>}
  </section>;
}
