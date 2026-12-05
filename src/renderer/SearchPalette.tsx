import { useEffect, useRef, useState } from 'react';
import type { DesktopAPI } from '../contracts/desktop';
import type { PaperHit } from '../contracts/library';
import type { Page } from '../contracts/pages';

export function SearchPalette({ api, close, open, openPaper }: { api: DesktopAPI; close: () => void; open: (id: string) => void; openPaper:(hit:PaperHit)=>void }) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState('');
  const [hits, setHits] = useState<(Pick<Page, 'id' | 'title'>&{page?:number})[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    input.current?.focus();
    let current = true;
    void api.workspace.listTree().then(reply => {
      if (current) { if (reply.ok) setProfile(reply.data.profile); else setError(reply.message); }
    }, () => { if (current) setError('Could not open search.'); });
    return () => { current = false; modal.close(); };
  }, [api]);
  useEffect(() => {
    let current = true;
    setHits([]); setIndex(0);
    if (!query.trim() || !profile) { setBusy(false); return; }
    setBusy(true); setError('');
    void Promise.all([api.editor!.search({profile,query}),api.library?.search({profile,query})]).then(([reply,papers]) => {
      if (!current) return;
      if (!reply.ok) setError(reply.message); else if (papers && !papers.ok) setError(papers.message); else setHits([...reply.data.hits,...(papers?.data??[])]);
      setBusy(false);
    }, () => { if (current) { setError('Search unavailable.'); setBusy(false); } });
    return () => { current = false; };
  }, [api, profile, query]);
  function choose(hit:(typeof hits)[number]) {if(hit.page) openPaper({id:hit.id,title:hit.title,page:hit.page});else open(hit.id);}
  return <dialog ref={dialog} className="search-palette" aria-label="Workspace search" onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); setIndex(n => (n + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1));
      } else if (e.key === 'Enter' && hits[index] && e.target instanceof HTMLInputElement) {
        e.preventDefault(); choose(hits[index]);
      }
    }}>
    <div className="palette-heading"><label htmlFor="workspace-search">Search pages and PDFs</label><button onClick={close}>Close</button></div>
    <input ref={input} id="workspace-search" type="search" autoFocus autoComplete="off" maxLength={160} value={query}
      placeholder="Page or paper text" aria-controls="search-results" aria-activedescendant={hits[index] ? 'hit-' + index : undefined}
      onChange={e => setQuery(e.target.value)} />
    {error ? <p role="alert">{error}</p> : busy ? <p role="status">Searching…</p> :
      query.trim() && !hits.length && <p role="status">No matching pages</p>}
    <div id="search-results" role="listbox" aria-label="Search results">{hits.map((hit, i) => <button type="button" role="option"
      aria-selected={i === index} id={'hit-' + i} key={hit.id+':'+(hit.page??'')} onClick={() => choose(hit)}>{hit.title}{hit.page ? ' · page '+hit.page : ''}</button>)}</div>
  </dialog>;
}
