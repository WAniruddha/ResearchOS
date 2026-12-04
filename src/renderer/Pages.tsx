import type { Flush } from './DocumentEditor';
import type { EditorAPI } from '../contracts/editor';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Page, WorkspaceAPI, WorkspaceReply, WorkspaceState } from '../contracts/pages';
import { storageLimits } from '../domain/pages';

const DocumentEditor = lazy(async () => ({ default: (await import('./DocumentEditor')).DocumentEditor }));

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
export function Pages({ api, editor, flush, requested }: {
  api: WorkspaceAPI | undefined; editor: EditorAPI | undefined; flush: Flush; requested: { id: string } | null;
}) {
  const [state, setState] = useState<WorkspaceState>();
  const [load, setLoad] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [parent, setParent] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newParent, setNewParent] = useState('');
  const [backup, setBackup] = useState('');
  const newId = useRef('');
  const editBase = useRef<{ id: string; profile: string; revision: number } | null>(null);
  const controls = useRef<HTMLFieldSetElement>(null);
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
  const appliedRequest = useRef<typeof requested>(null);
  useEffect(() => {
    if (!requested || !state || appliedRequest.current === requested) return;
    appliedRequest.current = requested;
    const page = state.pages.find(p => p.id === requested.id);
    if (page) { openPage(page, state.profile); setCollapsed(new Set()); }
    else setError('This page is no longer available.');
  }, [requested, state]);
  async function selectPage(id: string) {
    if (locked.current || !(await flush.current())) return;
    const next = state?.pages.find(p => p.id === id);
    if (next) { openPage(next); setNotice(''); setError(''); }
  }
  function acknowledge(id: string, revision: number) {
    if (editBase.current?.id === id) editBase.current = { ...editBase.current, revision };
    setState(prev => prev && ({ ...prev, pages: prev.pages.map(p => p.id === id ? { ...p, revision } : p) }));
  }
  function reload() { setBusy(true); setError(''); setNotice(''); setLoad(value => value + 1); }
  async function recoverEditor(openId?: string) {
    if (locked.current) return;
    locked.current = true;
    const nextId = openId ?? selected;
    openPage();
    setBusy(true);
    try {
      const reply = await api?.listTree();
      if (!reply?.ok) { setError('Could not reload pages.'); return; }
      setState(reply.data); setEditorEpoch(n => n + 1);
      openPage(reply.data.pages.find(p => p.id === nextId), reply.data.profile);
    } catch { setError('Could not reload pages.'); }
    finally { locked.current = false; setBusy(false); }
  }
  async function save(operation: () => Promise<WorkspaceReply>, success: string) {
    if (locked.current || busy) return;
    locked.current = true;
    const fieldset = controls.current;
    if (fieldset) fieldset.inert = true;
    if (!(await flush.current())) { if (fieldset) fieldset.inert = false; locked.current = false; return; }
    setBusy(true); setError(''); setNotice('Saving…');
    try {
      const reply = await operation();
      if (!reply.ok) { setError(reply.message); setNotice(''); return; }
      const next = reply.data;
      setState(next);
      if (next.profile !== state?.profile) {
        openPage(); setNewTitle(''); setNewParent(''); newId.current = '';
      } else if (next.changed) {
        setEditorEpoch(v => v + 1);
        openPage(next.pages.find(p => p.id === next.changed), next.profile);
        if (next.changed === newId.current) { newId.current = ''; setNewTitle(''); }
      } else if (selected && !next.pages.some(p => p.id === selected)) openPage();
      if (next.backups.length > (state?.backups.length ?? 0)) setBackup(next.backups.at(-1)!.id);
      setNotice(success);
    } catch { setError('Could not complete the operation. Reload pages to check the saved state.'); setNotice(''); }
    finally { if (fieldset) fieldset.inert = false; locked.current = false; setBusy(false); }
  }
  const feedback = error ? <div role="alert" className="page-feedback">{error}{' '}
    <button className="back" onClick={reload} disabled={busy}>Reload pages</button></div>
    : <p role="status" className="page-feedback">{busy && !state ? 'Loading pages…' : notice}</p>;
  if (!state || !api) return feedback;
  const { profile, profiles, backups } = state;
  const pages = treeOrder(state.pages);
  const createParent = state.pages.some(p => p.id === newParent) ? newParent : '';
  const page = state.pages.find(p => p.id === selected);
  const titleChanged = draft.trim().length > 0 && draft.trim() !== page?.title;
  const target = editBase.current;
  const byId = new Map(pages.map(p => [p.id,p]));
  const hidden = new Set<string>();
  const depth = new Map<string,number>();
  for (const item of pages) {
    depth.set(item.id, item.parent ? (depth.get(item.parent) ?? 0) + 1 : 0);
    if (item.parent && (collapsed.has(item.parent) || hidden.has(item.parent))) hidden.add(item.id);
  }
  const parents = new Set(pages.map(p => p.parent));
  const ancestors: Page[] = [];
  for (let p = page; p; p = p.parent ? byId.get(p.parent) : undefined) ancestors.unshift(p);
  const siblings = pages.filter(p => p.parent === page?.parent);
  const siblingIndex = siblings.findIndex(p => p.id === selected);
  function reorder(item: Page, parent: string | null, before: string | null) {
    void save(() => api!.movePage({ profile, id: item.id, revision: editBase.current?.id === item.id ? editBase.current.revision : item.revision, parent, before }), 'Page moved.');
  }
  const backupId = backup || backups.at(-1)?.id;
  const profileLabel = (id: string) => id === 'primary' ? 'Original profile' : 'Restored copy ' + profiles.indexOf(id);
  return <section className="pages-workspace" aria-label="Local pages">
    {feedback}
    <fieldset ref={controls} disabled={busy} className="page-controls">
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
        {pages.length > 0 && <ul className="page-list">{pages.filter(p => !hidden.has(p.id)).map(p => <li key={p.id} data-depth={Math.min(depth.get(p.id) ?? 0, 4)}
          draggable onDragStart={e => e.dataTransfer.setData('application/x-researchos-page', p.id)}
          onDragOver={e => { if (e.dataTransfer.types.includes('application/x-researchos-page')) e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); const item = byId.get(e.dataTransfer.getData('application/x-researchos-page'));
            if (item && item.id !== p.id) reorder(item, p.parent, p.id); }}>
          {parents.has(p.id) && <button type="button" className="disclose" aria-label={(collapsed.has(p.id) ? 'Expand ' : 'Collapse ') + p.title}
            aria-expanded={!collapsed.has(p.id)} onClick={() => setCollapsed(prev => {
              const next = new Set(prev); if (next.has(p.id)) next.delete(p.id); else next.add(p.id); return next;
            })} />}
          <button type="button" aria-pressed={p.id === selected} onClick={() => void selectPage(p.id)}>
            {p.parent && <span className="child-branch" aria-hidden="true" />}{p.title}</button></li>)}</ul>}
      </section>
        {page && target && <section aria-label="Open page" className="open-page">{ancestors.length > 1 && <p className="breadcrumb" aria-label="Page breadcrumb">{ancestors.map(p => p.title).join(' / ')}</p>}
          <h2>{page.title}</h2>
          {editor && <Suspense fallback={<p role="status">Loading editor…</p>}><DocumentEditor key={profile + page.id + editorEpoch} api={editor} id={page.id} profile={profile} pages={pages}
            flush={flush} recover={id => void recoverEditor(id)} openPage={id => void selectPage(id)} ack={acknowledge} /></Suspense>}
          <form className="page-form" onSubmit={e => { e.preventDefault(); if (titleChanged) void save(() => api.renamePage({ ...editBase.current!, title: draft }), 'Title saved.'); }}>
            <label>Page title<input value={draft} maxLength={storageLimits.title} onChange={e => setDraft(e.target.value)} /></label>
            {titleChanged && <button className="back">Save title</button>}
          </form>
          <label>Move under<select value={parent} onChange={e => setParent(e.target.value)}><option value="">Top level</option>
            {pages.filter(p => p.id !== page.id).map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          <div className="sample-actions"><button className="back" disabled={(parent || null) === page.parent} onClick={() => void save(() => api.movePage({ ...editBase.current!, parent: parent || null }), 'Page moved.')}>Move page</button>
            <button type="button" className="back" disabled={siblingIndex <= 0} onClick={() => reorder(page, page.parent, siblings[siblingIndex-1]!.id)}>Move page up</button>
            <button type="button" className="back" disabled={siblingIndex < 0 || siblingIndex >= siblings.length-1} onClick={() => reorder(page, page.parent, siblings[siblingIndex+2]?.id ?? null)}>Move page down</button>
            <button className="back" onClick={() => void save(() => api.archivePage(editBase.current!), 'Page archived.')}>Archive page</button></div>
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
