import { useEffect, useRef, useState } from 'react';
import type { Page, WorkspaceAPI, WorkspaceReply, WorkspaceState } from '../contracts/pages';
import { storageLimits } from '../domain/pages';

function treeOrder(pages: Page[]) {
  const children = new Map<string | null, Page[]>();
  for (const page of pages) {
    const siblings = children.get(page.parent) ?? [];
    siblings.push(page);
    children.set(page.parent, siblings);
  }
  const pending = [...children.get(null) ?? []].reverse();
  const ordered: Page[] = [];
  while (pending.length) {
    const page = pending.pop()!;
    ordered.push(page);
    pending.push(...[...children.get(page.id) ?? []].reverse());
  }
  return ordered;
}
export function Pages({ api }: { api: WorkspaceAPI | undefined }) {
  const [state, setState] = useState<WorkspaceState>();
  const [load, setLoad] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [parent, setParent] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newParent, setNewParent] = useState('');
  const [backup, setBackup] = useState('');
  const newId = useRef('');
  const editBase = useRef<{ id: string; profile: string; revision: number } | null>(null);
  const locked = useRef(false);
  useEffect(() => {
    let current = true;
    const refresh = async () => {
      try {
        const reply = await api?.listTree();
        if (!current) return;
        if (!reply?.ok) throw new Error();
        setState(reply.data);
        if (load && editBase.current) {
          const base = editBase.current;
          const latest = reply.data.pages.find(page => page.id === base.id);
          if (base.profile === reply.data.profile && latest) editBase.current = { ...base, revision: latest.revision };
          else { editBase.current = null; setSelected(null); setDraft(''); setParent(''); }
        }
        setError('');
        if (load) setNotice('Reloaded. Review your changes before saving.');
      } catch { if (current) setError('Could not load pages.'); }
      finally { if (current) setBusy(false); }
    };
    void refresh();
    return () => { current = false; };
  }, [api, load]);

  function openPage(page?: Page, profile = state?.profile) {
    editBase.current = page && profile ? { profile, id: page.id, revision: page.revision } : null;
    setSelected(page?.id ?? null);
    setDraft(page?.title ?? '');
    setParent(page?.parent ?? '');
  }
  function reload() { setBusy(true); setError(''); setNotice(''); setLoad(value => value + 1); }
  async function save(operation: () => Promise<WorkspaceReply>, success: string) {
    if (locked.current || busy) return;
    locked.current = true;
    setBusy(true); setError(''); setNotice('Saving…');
    try {
      const reply = await operation();
      if (!reply.ok) { setError(reply.message); setNotice(''); return; }
      const next = reply.data;
      setState(next);
      if (next.profile !== state?.profile) {
        openPage(); setNewTitle(''); setNewParent(''); newId.current = '';
      } else if (next.changed) {
        openPage(next.pages.find(p => p.id === next.changed), next.profile);
        if (next.changed === newId.current) { newId.current = ''; setNewTitle(''); }
      } else if (selected && !next.pages.some(p => p.id === selected)) openPage();
      if (next.backups.length > (state?.backups.length ?? 0)) setBackup(next.backups.at(-1)!.id);
      setNotice(success);
    } catch { setError('Could not complete the operation. Reload pages to check the saved state.'); setNotice(''); }
    finally { locked.current = false; setBusy(false); }
  }
  const feedback = error ? <div role="alert" className="page-feedback">{error}{' '}
    <button className="back" onClick={reload} disabled={busy}>Reload pages</button></div>
    : <p role="status" className="page-feedback">{busy && !state ? 'Loading pages…' : notice}</p>;
  if (!state || !api) return feedback;
  const { profile, profiles, backups } = state;
  const pages = treeOrder(state.pages);
  const createParent = state.pages.some(p => p.id === newParent) ? newParent : '';
  const page = state.pages.find(p => p.id === selected);
  const target = editBase.current;
  const backupId = backup || backups.at(-1)?.id;
  const profileLabel = (id: string) => id === 'primary' ? 'Original profile' : 'Restored copy ' + profiles.indexOf(id);
  return <section className="pages-workspace" aria-label="Local pages">
    {feedback}
    <fieldset disabled={busy} className="page-controls">
      <legend className="sr-only">Manage synthetic pages</legend>
      <div className="workspace-bar"><label>Active profile <select value={profile} onChange={e => {
        const id = e.target.value; void save(() => api.selectProfile(profile, id), 'Opened ' + profileLabel(id) + '.');
      }}>{profiles.map(id => <option key={id} value={id}>{profileLabel(id)}</option>)}</select></label></div>
      {state.needsRecovery && <p role="alert">This profile could not be opened. Select another profile or restore a saved backup below.</p>}
      {!state.needsRecovery && <form className="page-form" onSubmit={e => {
        e.preventDefault();
        if (!newId.current) newId.current = crypto.randomUUID();
        void save(() => api.createPage({ profile, id: newId.current, title: newTitle, parent: createParent || null }), 'Page created.');
      }}>
        <label>New page title<input value={newTitle} maxLength={storageLimits.title} onChange={e => { newId.current = ''; setNewTitle(e.target.value); }} /></label>
        {pages.length > 0 && <label>Parent for new page<select value={createParent} onChange={e => { newId.current = ''; setNewParent(e.target.value); }}>
          <option value="">Top level</option>{pages.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
        <button className="back primary" disabled={!newTitle.trim()}>Create page</button>
      </form>}
      {!state.needsRecovery && <div className="page-columns"><section aria-label="Page list"><h2>{pages.length ? 'Your pages' : 'No pages yet'}</h2>
        {pages.length > 0 && <ul className="page-list">{pages.map(p => <li key={p.id}>
          <button type="button" aria-pressed={p.id === selected} onClick={() => { openPage(p); setNotice(''); }}>
            {p.parent && <span aria-hidden="true">↳ </span>}{p.title}</button></li>)}</ul>}
      </section>
        {page && target && <section aria-label="Open page" className="open-page"><h2>{page.title}</h2>
          <form className="page-form" onSubmit={e => { e.preventDefault(); void save(() => api.renamePage({ ...target, title: draft }), 'Title saved.'); }}>
            <label>Page title<input value={draft} maxLength={storageLimits.title} onChange={e => setDraft(e.target.value)} /></label>
            <button className="back" disabled={!draft.trim() || draft.trim() === page.title}>Save title</button>
          </form>
          <label>Move under<select value={parent} onChange={e => setParent(e.target.value)}><option value="">Top level</option>
            {pages.filter(p => p.id !== page.id).map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          <div className="sample-actions"><button className="back" disabled={(parent || null) === page.parent} onClick={() => void save(() => api.movePage({ ...target, parent: parent || null }), 'Page moved.')}>Move page</button>
            <button className="back" onClick={() => void save(() => api.archivePage(target), 'Page archived.')}>Archive page</button></div>
        </section>}</div>}
      <details className="recovery" open={state.needsRecovery || undefined}><summary>Backup and recovery</summary>
        <p>Restore opens a new profile. You can switch back to the original above.</p>
        <button className="back" disabled={state.needsRecovery} onClick={() => void save(() => api.createBackup(profile), 'Backup created.')}>Create backup</button>
        {backups.length > 0 && <div className="backup-choice"><label>Saved backup<select value={backupId} onChange={e => setBackup(e.target.value)}>
          {backups.map((b, i) => <option key={b.id} value={b.id}>Backup {i + 1} · {b.pages} {b.pages === 1 ? 'page' : 'pages'}</option>)}</select></label>
          <button className="back" onClick={() => void save(() => api.restoreBackup(profile, backupId!), 'Backup restored to a new profile.')}>Restore to new profile</button></div>}
        <button className="back" onClick={() => void save(() => api.restoreBackup(profile, 'damaged-sample'), 'Sample checked.')}>Check damaged sample</button>
      </details>
    </fieldset>
  </section>;
}

