import { useEffect, useRef, useState } from 'react';
import type { DesktopAPI } from '../contracts/desktop';
import type { Page } from '../contracts/pages';

export function SearchPalette({ api, close, open }: { api: DesktopAPI; close: () => void; open: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState('');
  const [hits, setHits] = useState<Pick<Page, 'id' | 'title'>[]>([]);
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
    void api.editor!.search({ profile, query }).then(reply => {
      if (!current) return;
      if (reply.ok) setHits(reply.data.hits); else setError(reply.message);
      setBusy(false);
    }, () => { if (current) { setError('Search unavailable.'); setBusy(false); } });
    return () => { current = false; };
  }, [api, profile, query]);
  return <dialog ref={dialog} className="search-palette" aria-label="Workspace search" onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); setIndex(n => (n + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1));
      } else if (e.key === 'Enter' && hits[index] && e.target instanceof HTMLInputElement) {
        e.preventDefault(); open(hits[index].id);
      }
    }}>
    <div className="palette-heading"><label htmlFor="workspace-search">Search pages</label><button onClick={close}>Close</button></div>
    <input ref={input} id="workspace-search" type="search" autoFocus autoComplete="off" maxLength={160} value={query}
      placeholder="Page title or text" aria-controls="search-results" aria-activedescendant={hits[index] ? 'hit-' + hits[index].id : undefined}
      onChange={e => setQuery(e.target.value)} />
    {error ? <p role="alert">{error}</p> : busy ? <p role="status">Searching…</p> :
      query.trim() && !hits.length && <p role="status">No matching pages</p>}
    <div id="search-results" role="listbox" aria-label="Search results">{hits.map((hit, i) => <button type="button" role="option"
      aria-selected={i === index} id={'hit-' + hit.id} key={hit.id} onClick={() => open(hit.id)}>{hit.title}</button>)}</div>
  </dialog>;
}
