import { useEffect, useRef, useState } from 'react';
import type { Annotation, AnnotationAPI, AnnotationSummary } from '../contracts/annotations';
import { annotationLimits, orderedFragments, type AnnotationOrder, type Fragment, type NoteFields } from '../domain/annotations';
import type { Paper } from '../contracts/library';

import { ReaderKnowledge, type KnowledgeTarget } from './KnowledgeLinks';
import type { KnowledgeAPI } from '../contracts/knowledge';

interface Props {
  knowledge: KnowledgeAPI | undefined;
  openKnowledge: ((target: KnowledgeTarget) => void) | undefined;
  requested: string | undefined;
  api: AnnotationAPI;
  profile: string;
  paper: Paper;
  selection: Fragment[];
  clearSelection: () => void;
  selected: Annotation | null;
  show: (annotation: Annotation | null, target?: Annotation['fragments'][number]) => void;
}
const blank: NoteFields = { note: '', label: '', colour: 'amber' };
function noteFields({ note, label, colour }: NoteFields): NoteFields { return { note, label, colour }; }
const failures = {
  unresolved: 'Unresolved anchor. The saved passage could not be verified.',
  'hash-mismatch': 'Original PDF hash mismatch. The stored bytes differ from this highlight’s source.',
  'missing-original': 'Original PDF missing. This highlight cannot be opened.'
};
export function AnnotationPane({ api, profile, paper, selection, clearSelection, selected, show, knowledge, openKnowledge, requested }: Props) {
  const [request, setRequest] = useState<{ order: AnnotationOrder; offset: number | 'last-note' | { annotation: string } }>({ order: 'reading', offset: requested ? { annotation: requested } : 'last-note' });
  const [{ items, total, offset }, setPage] = useState({ items: [] as AnnotationSummary[], total: 0, offset: 0 });
  const { order } = request;
  const [listing, setListing] = useState<'loading' | 'ready' | 'error'>('loading');
  const [group, setGroup] = useState<Fragment[]>([]), [note, setNote] = useState<NoteFields>(blank);
  const [noteMessage, setNoteMessage] = useState('');
  const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const operation = useRef(false), alive = useRef(true);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const version = paper.version;
  const edited = selected !== null && (note.note !== selected.note || note.colour !== selected.colour || note.label !== selected.label);
  const savedStatus = noteMessage || (selected?.note ? 'Note saved.' : '');
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let live = true;
    setListing('loading');
    void api.list({ profile, version, ...request }).then(r => {
      if (!live) return;
      if (!r.ok) throw Error(r.message);
      const { items, total, resume } = r.data;
      const offset = typeof request.offset === 'number' ? request.offset : (resume?.offset ?? 0);
      if (!items.length && offset > 0) { setRequest({ order: request.order, offset: Math.max(0, offset - annotationLimits.pageSize) }); return; }
      setPage({ items, total, offset });
      if (resume && !operation.current) {
        show(resume.annotation, typeof request.offset === 'object' && resume.annotation.status === 'resolved' ? resume.annotation.fragments[0] : undefined);
        setNote(noteFields(resume.annotation));
      }
      setListing('ready');
    }).catch(e => {
      if (!live) return;
      setPage({ items: [], total: 0, offset: 0 }); setListing('error');
      setError(e instanceof Error ? e.message : 'Saved highlights could not be loaded.');
    });
    return () => { live = false; };
  }, [api, profile, version, request, show]);
  async function perform(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(''); setMessage(''); setNoteMessage('');
    try { await action(); } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The annotation operation could not finish.'); }
    finally { operation.current = false; if (alive.current) setBusy(false); }
  }
  async function open(id: string, fragmentId?: string, move = true) {
    const r = await api.resolve({ profile, version, id });
    if (!r.ok) throw Error(r.message);
    if (!alive.current) return;
    const annotation = r.data;
    const target = fragmentId ? annotation.fragments.find(f => f.id === fragmentId) : annotation.fragments[0];
    const keepDraft = selected?.id === id && edited;
    if (keepDraft && annotation.revision !== selected.revision) throw Error('The saved note changed. Your draft is still open.');
    show(annotation, move && annotation.status === 'resolved' ? target : undefined);
    if (!keepDraft) setNote(noteFields(annotation));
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
    pending.current = null; setGroup([]); setRequest({ order, offset });
    await open(r.data, undefined, false); setMessage('Highlight saved.');
  }
  async function saveNote(fields: NoteFields) {
    if (!selected) return;
    const r = await api.updateNote({ profile, version, id: selected.id, revision: selected.revision, ...fields });
    if (!r.ok) throw Error(r.message);
    if (!alive.current) return;
    show({ ...selected, ...fields, revision: r.data }); setNote(fields); setRequest({ order, offset });
    setNoteMessage(selected.note && !fields.note ? 'Note deleted.' : 'Note saved.');
  }
  const selectedIndex = items.findIndex(item => item.id === selected?.id);
  async function moveSelected(direction: 'earlier' | 'later') {
    const item = items[selectedIndex];
    if (!item) return;
    const result = await api.move({ profile, version, id: item.id, position: item.position, direction });
    if (!result.ok) { setRequest({ order, offset }); throw Error(result.message); }
    const index = offset + selectedIndex + (direction === 'earlier' ? -1 : 1);
    setRequest({ order, offset: Math.floor(index / annotationLimits.pageSize) * annotationLimits.pageSize });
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
    <label>Order<select aria-label="Order" value={order} onChange={e => setRequest({ order: e.target.value as AnnotationOrder, offset: 0 })}>
      <option value="reading">Source reading order</option><option value="created">Creation order</option>
      <option value="manual">Manual order</option></select></label>
    {listing === 'ready' && order === 'manual' && selectedIndex >= 0 && <div className="selection-actions">
      <button disabled={busy || offset + selectedIndex === 0} onClick={() => void perform(() => moveSelected('earlier'))}>Move earlier</button>
      <button disabled={busy || offset + selectedIndex >= total - 1} onClick={() => void perform(() => moveSelected('later'))}>Move later</button>
    </div>}
    {items.length > 0 && <h4>Highlights and notes</h4>}
    <ul aria-label="Saved highlights">{items.map(a => <li key={a.id}><button aria-pressed={selected?.id === a.id} disabled={busy}
      onClick={() => void perform(() => open(a.id))}><span className={'colour-dot colour-' + a.colour} />p. {a.pageLabel} · {a.preview}
      {a.count > 1 && ' · ' + a.count + ' fragments'}{a.label && ' · ' + a.label}
      {a.notePreview.trim() && <span className="note-preview"><strong>Note</strong> · {a.notePreview}</span>}</button></li>)}</ul>
    {listing === 'loading' && <p role="status">Loading highlights…</p>}
    {listing === 'ready' && !items.length && <p>Select text in the PDF and choose <strong>Save highlight</strong> to add a note.</p>}
    {listing === 'ready' && items.length > 0 && !selected && <p>Choose a highlight to read or write its note.</p>}
    {total > annotationLimits.pageSize && <div className="selection-actions"><button disabled={!offset} onClick={() => setRequest({ order, offset: offset - annotationLimits.pageSize })}>Previous highlights</button>
      <span>{offset + 1}–{Math.min(total, offset + annotationLimits.pageSize)} of {total}</span>
      <button disabled={offset + annotationLimits.pageSize >= total} onClick={() => setRequest({ order, offset: offset + annotationLimits.pageSize })}>Next highlights</button></div>}
    {selected && <div className="annotation-detail">
      {selected.status !== 'resolved' && <p role="alert">{failures[selected.status]}</p>}
      <label>Your note<textarea aria-label="Your note" disabled={busy} value={note.note} maxLength={4096} rows={3} onChange={e => setNote({ ...note, note: e.target.value })} /></label>
      <label>Label<input aria-label="Label" disabled={busy} value={note.label} maxLength={64} onChange={e => setNote({ ...note, label: e.target.value })} /></label>
      <label>Colour<select aria-label="Colour" disabled={busy} value={note.colour} onChange={e => setNote({ ...note, colour: e.target.value as NoteFields['colour'] })}>
        <option value="amber">Amber</option><option value="teal">Teal</option><option value="violet">Violet</option></select></label>
      <div className="selection-actions"><button disabled={busy} onClick={() => void perform(() => saveNote(note))}>Save note</button>
        <button disabled={busy || !selected.note} onClick={() => void perform(() => saveNote({ ...note, note: '' }))}>Delete note</button>
        <span role="status">{edited ? 'Unsaved changes' : savedStatus}</span></div>
      <h4>Source quote</h4>
      {selected.fragments.map((f, index) => <div key={f.id}><blockquote>{f.quote}</blockquote>
        <button disabled={busy || selected.status !== 'resolved'} onClick={() => void perform(() => open(selected.id, f.id))}>Jump to page {f.pageLabel}
          {selected.fragments.some(other => other.id !== f.id && other.pageIndex === f.pageIndex) && ' · passage ' + (index + 1)}</button></div>)}
      {knowledge && openKnowledge && <ReaderKnowledge key={selected.id} api={knowledge} profile={profile} annotation={selected} edited={edited} open={openKnowledge} />}
      <p>Evidence exports are unencrypted. Choose a folder for the original PDF, source locators and your note.</p>
      <div className="selection-actions"><button disabled={busy || selected.status !== 'resolved'} onClick={() => void perform(async () => {
        const r = await api.exportEvidence({ profile, version, id: selected.id });
        if (!r.ok) throw Error(r.message);
        setMessage(r.data === 'exported' ? 'Evidence exported with the verified original.' : 'Export cancelled.');
      })}>Export evidence</button>
        <button disabled={busy} onClick={() => setConfirmDelete(!confirmDelete)}>Delete highlight</button></div>
      {confirmDelete && <div><p>Delete this highlight and its note? Linked concepts will retain a read-only record of the source passage.</p><button disabled={busy} onClick={() => void perform(async () => {
        const r = await api.remove({ profile, version, id: selected.id, revision: selected.revision });
        if (!r.ok) throw Error(r.message);
        show(null); setConfirmDelete(false); setRequest({ order, offset }); setMessage('Highlight deleted.');
      })}>Confirm deletion</button><button onClick={() => setConfirmDelete(false)}>Keep highlight</button></div>}
    </div>}
    {message && <p aria-live="polite">{message}</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
