import { useEffect, useRef, useState } from 'react';
import type { Annotation, AnnotationAPI, AnnotationSummary } from '../contracts/annotations';
import { annotationLimits, orderedFragments, type AnnotationOrder, type Fragment, type NoteFields } from '../domain/annotations';
import type { Paper } from '../contracts/library';

interface Props {
  api: AnnotationAPI;
  profile: string;
  paper: Paper;
  selection: Fragment[];
  clearSelection: () => void;
  selected: Annotation | null;
  show: (annotation: Annotation | null, target?: Annotation['fragments'][number]) => void;
}
const blank: NoteFields = { note: '', label: '', colour: 'amber' };
const failures = {
  unresolved: 'Unresolved anchor. The saved passage could not be verified.',
  'hash-mismatch': 'Original PDF hash mismatch. The stored bytes differ from this highlight’s source.',
  'missing-original': 'Original PDF missing. This highlight cannot be opened.'
};
export function AnnotationPane({ api, profile, paper, selection, clearSelection, selected, show }: Props) {
  const [order, setOrder] = useState<AnnotationOrder>('reading'), [offset, setOffset] = useState(0);
  const [items, setItems] = useState<AnnotationSummary[]>([]), [total, setTotal] = useState(0), [refresh, setRefresh] = useState(0);
  const [listing, setListing] = useState<'loading' | 'ready' | 'error'>('loading');
  const [group, setGroup] = useState<Fragment[]>([]), [note, setNote] = useState<NoteFields>(blank);
  const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const operation = useRef(false), alive = useRef(true);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const version = paper.version;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let live = true;
    setListing('loading');
    void api.list({ profile, version, order, offset }).then(r => {
      if (!live) return;
      if (!r.ok) { setItems([]); setTotal(0); setListing('error'); setError(r.message); return; }
      if (!r.data.items.length && offset > 0) { setOffset(Math.max(0, offset - annotationLimits.pageSize)); return; }
      setItems(r.data.items); setTotal(r.data.total); setListing('ready');
    });
    return () => { live = false; };
  }, [api, profile, version, order, offset, refresh]);
  async function perform(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The annotation operation could not finish.'); }
    finally { operation.current = false; if (alive.current) setBusy(false); }
  }
  async function open(id: string, fragmentId?: string, move = true) {
    const r = await api.resolve({ profile, version, id });
    if (!r.ok) throw Error(r.message);
    if (!alive.current) return;
    const annotation = r.data;
    const target = fragmentId ? annotation.fragments.find(f => f.id === fragmentId) : annotation.fragments[0];
    const keepDraft = selected?.id === id &&
      (note.note !== selected.note || note.colour !== selected.colour || note.label !== selected.label);
    if (keepDraft && annotation.revision !== selected.revision) throw Error('The saved note changed. Your draft is still open.');
    show(annotation, move && annotation.status === 'resolved' ? target : undefined);
    if (!keepDraft) setNote({ note: annotation.note, label: annotation.label, colour: annotation.colour });
    setConfirmDelete(false);
  }
  function assemble() {
    try { return orderedFragments([...group, ...selection]); }
    catch { throw Error('Select distinct passages within the highlight limits.'); }
  }
  async function saveHighlight() {
    const fragments = assemble();
    const key = JSON.stringify(fragments);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    // Keep the submitted group for retry. The reader can select the next passage during verification.
    setGroup(fragments);
    clearSelection();
    const r = await api.create({ profile, version, hash: paper.hash, id: pending.current.id, fragments, ...blank });
    if (!r.ok) throw Error(r.message);
    if (!alive.current) return;
    pending.current = null; setGroup([]); setRefresh(n => n + 1);
    await open(r.data, undefined, false); setMessage('Highlight saved.');
  }
  async function saveNote(fields: NoteFields) {
    if (!selected) return;
    const r = await api.updateNote({ profile, version, id: selected.id, revision: selected.revision, ...fields });
    if (!r.ok) throw Error(r.message);
    if (!alive.current) return;
    show({ ...selected, ...fields, revision: r.data }); setNote(fields); setRefresh(n => n + 1); setMessage('Note saved.');
  }
  const selectedIndex = items.findIndex(item => item.id === selected?.id);
  async function moveSelected(direction: 'earlier' | 'later') {
    const item = items[selectedIndex];
    if (!item) return;
    const result = await api.move({ profile, version, id: item.id, position: item.position, direction });
    if (!result.ok) { setRefresh(n => n + 1); throw Error(result.message); }
    const index = offset + selectedIndex + (direction === 'earlier' ? -1 : 1);
    setOffset(Math.floor(index / annotationLimits.pageSize) * annotationLimits.pageSize);
    setRefresh(n => n + 1);
  }
  return <section className="annotation-pane" aria-label="Source annotations">
    <h3>Source annotations</h3>
    <div className="selection-actions">
      <button disabled={busy || (!selection.length && !group.length)} onClick={() => void perform(saveHighlight)}>Save highlight</button>
      <button disabled={busy || !selection.length} onClick={() => void perform(async () => {
        setGroup(assemble()); clearSelection(); setMessage('Passage added. Select another passage or save the highlight.');
      })}>Add selection to group</button>
      {(selection.length > 0 || group.length > 0) && <button disabled={busy} onClick={() => { setGroup([]); clearSelection(); setMessage(''); }}>Clear selection</button>}
    </div>
    {group.length > 0 && <p>{group.length} {group.length === 1 ? 'fragment' : 'fragments'} in group</p>}
    <label>Order<select aria-label="Order" value={order} onChange={e => { setOffset(0); setOrder(e.target.value as typeof order); }}>
      <option value="reading">Source reading order</option><option value="created">Creation order</option>
      <option value="manual">Manual order</option></select></label>
    {listing === 'ready' && order === 'manual' && selectedIndex >= 0 && <div className="selection-actions">
      <button disabled={busy || offset + selectedIndex === 0} onClick={() => void perform(() => moveSelected('earlier'))}>Move earlier</button>
      <button disabled={busy || offset + selectedIndex >= total - 1} onClick={() => void perform(() => moveSelected('later'))}>Move later</button>
    </div>}
    <ul aria-label="Saved highlights">{items.map(a => <li key={a.id}><button aria-pressed={selected?.id === a.id} disabled={busy}
      onClick={() => void perform(() => open(a.id))}><span className={'colour-dot colour-' + a.colour} />p. {a.pageLabel} · {a.preview}
      {a.count > 1 && ' · ' + a.count + ' fragments'}{a.label && ' · ' + a.label}</button></li>)}</ul>
    {listing === 'loading' && <p role="status">Loading highlights…</p>}
    {listing === 'ready' && !items.length && <p>No saved highlights.</p>}
    {total > annotationLimits.pageSize && <div className="selection-actions"><button disabled={!offset} onClick={() => setOffset(offset - annotationLimits.pageSize)}>Previous highlights</button>
      <span>{offset + 1}–{Math.min(total, offset + annotationLimits.pageSize)} of {total}</span>
      <button disabled={offset + annotationLimits.pageSize >= total} onClick={() => setOffset(offset + annotationLimits.pageSize)}>Next highlights</button></div>}
    {selected && <div className="annotation-detail"><h4>Source quote</h4>
      {selected.status !== 'resolved' && <p role="alert">{failures[selected.status]}</p>}
      {selected.fragments.map((f, index) => <div key={f.id}><blockquote>{f.quote}</blockquote>
        <button disabled={busy || selected.status !== 'resolved'} onClick={() => void perform(() => open(selected.id, f.id))}>Jump to page {f.pageLabel}
          {selected.fragments.some(other => other.id !== f.id && other.pageIndex === f.pageIndex) && ' · passage ' + (index + 1)}</button></div>)}
      <label>Your note<textarea aria-label="Your note" disabled={busy} value={note.note} maxLength={4096} rows={3} onChange={e => setNote({ ...note, note: e.target.value })} /></label>
      <label>Label<input aria-label="Label" disabled={busy} value={note.label} maxLength={64} onChange={e => setNote({ ...note, label: e.target.value })} /></label>
      <label>Colour<select aria-label="Colour" disabled={busy} value={note.colour} onChange={e => setNote({ ...note, colour: e.target.value as NoteFields['colour'] })}>
        <option value="amber">Amber</option><option value="teal">Teal</option><option value="violet">Violet</option></select></label>
      <div className="selection-actions"><button disabled={busy} onClick={() => void perform(() => saveNote(note))}>Save note</button>
        <button disabled={busy || !selected.note} onClick={() => void perform(() => saveNote({ ...note, note: '' }))}>Delete note</button></div>
      <p>Evidence exports are unencrypted. Choose a folder for the original PDF, source locators and your note.</p>
      <div className="selection-actions"><button disabled={busy || selected.status !== 'resolved'} onClick={() => void perform(async () => {
        const r = await api.exportEvidence({ profile, version, id: selected.id });
        if (!r.ok) throw Error(r.message);
        setMessage(r.data === 'exported' ? 'Evidence exported with the verified original.' : 'Export cancelled.');
      })}>Export evidence</button>
        <button disabled={busy} onClick={() => setConfirmDelete(!confirmDelete)}>Delete highlight</button></div>
      {confirmDelete && <div><p>Delete this highlight and its note?</p><button disabled={busy} onClick={() => void perform(async () => {
        const r = await api.remove({ profile, version, id: selected.id, revision: selected.revision });
        if (!r.ok) throw Error(r.message);
        show(null); setConfirmDelete(false); setRefresh(n => n + 1); setMessage('Highlight deleted.');
      })}>Confirm deletion</button><button onClick={() => setConfirmDelete(false)}>Keep highlight</button></div>}
    </div>}
    {message && <p aria-live="polite">{message}</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
