import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Editor } from '@tiptap/core';
import { undo, redo } from '@tiptap/pm/history';
import type { Page } from '../contracts/pages';
import type { EditorAPI, EditorDocument } from '../contracts/editor';
import { blockText, type Block } from '../domain/document';
import { DraftSave } from '../domain/draft-save';
import { workspaceErrors } from '../domain/pages';
import { extensions, blockNames, documentBlocks, editorJSON, extendTable, insertBlock, moveBlock } from './editor-schema';

export type Flush = RefObject<() => Promise<boolean>>;
type Props = {
  api: EditorAPI; profile: string; id: string; pages: Page[]; flush: Flush;
  recover: (id?: string) => void; openPage: (id: string) => void; ack: (id: string, revision: number) => void;
};
function BlockMenu({ select, close }: { select: (kind: Block['kind']) => void; close: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const choices = (Object.keys(blockNames) as Block['kind'][]).filter(kind => blockNames[kind].toLowerCase().includes(query.toLowerCase()));
  return <div role="dialog" aria-label="Insert block" className="block-menu" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % (choices.length || 1);
      setIndex(next);
      if (choices[next] && event.target instanceof HTMLButtonElement) {
        event.currentTarget.querySelector<HTMLElement>('#block-choice-' + choices[next])?.focus();
      }
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && choices[index]) { event.preventDefault(); select(choices[index]); }
  }}>
    <input autoFocus role="textbox" aria-label="Filter block types" aria-controls="workspace-block-choices"
      aria-activedescendant={choices[index] ? 'block-choice-' + choices[index] : undefined} value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }} />
    <div id="workspace-block-choices" role="listbox" aria-label="Block types">{choices.map((kind, i) => <button role="option" type="button"
      key={kind} id={'block-choice-' + kind} onFocus={() => setIndex(i)} aria-selected={i === index} onClick={() => select(kind)}>{blockNames[kind]}</button>)}</div>
    {!choices.length && <p>No matching blocks</p>}
  </div>;
}
function EditorSession(props: Props & { document: EditorDocument }) {
  const { api, profile, id, pages, flush, document: initial } = props;
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });
  const panel = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Editor | null>(null);
  const writer = useRef<DraftSave | null>(null);
  const copyAttempt = useRef<{ id: string; title: string; blocks: Block[] } | null>(null);
  const copying = useRef(false);
  const failOnce = useRef(false);
  const [, update] = useState(0);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const toolbarMenu = useRef(false);
  const [menu, setMenu] = useState(false);
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [compared, setCompared] = useState<EditorDocument>();
  useEffect(() => {
    let active = true;
    const refresh = () => { if (active) update(n => n + 1); };
    const save = new DraftSave(initial.revision, async (revision, blocks) => {
      const simulateFailure = failOnce.current;
      if (simulateFailure) { failOnce.current = false; if (active) setMessage(''); }
      const reply = await api.save({ profile, id, revision, blocks, ...(simulateFailure ? { simulateFailure: true } : {}) });
      if (!reply.ok) return reply;
      if (active) latest.current.ack(id, reply.data.revision);
      return { ok: true, revision: reply.data.revision };
    }, refresh);
    writer.current = save;
    flush.current = () => save.flush();
    const getTitle = (target: string) => latest.current.pages.find(page => page.id === target)?.title;
    const editor = new Editor({
      element: host.current!, injectCSS: false, content: editorJSON(initial.blocks),
      extensions: extensions(getTitle, target => {
        if (getTitle(target)) latest.current.openPage(target);
        else setMessage('Broken link. The linked page is archived or unavailable.');
      }),
      editorProps: {
        attributes: { role: 'textbox', 'aria-label': 'Page body', 'aria-multiline': 'true', spellcheck: 'false' },
        handleKeyDown: (_view, event) => {
          if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
          const selection = editor.state.selection.$from;
          if (!selection.parent.isTextblock || selection.parent.textContent.length > 0 || selection.depth !== 1 ||
            ['equation', 'code'].includes(selection.parent.type.name)) return false;
          event.preventDefault(); toolbarMenu.current = false; setMenu(true); return true;
        },
      },
      onUpdate: ({ editor }) => { copyAttempt.current = null; save.edit(documentBlocks(editor.state.doc)); },
      onSelectionUpdate: refresh,
    });
    instance.current = editor; refresh();
    return () => { active = false; flush.current = async () => true; save.dispose(); editor.destroy(); instance.current = null; };
  }, [initial, api, profile, id, flush]);
  useEffect(() => {
    for (const element of host.current?.querySelectorAll<HTMLElement>('[data-page]') ?? []) {
      element.textContent = pages.find(page => page.id === element.dataset.page)?.title ?? 'Broken link';
    }
  }, [pages]);
  const editor = instance.current;
  const save = writer.current;
  const activeNode = editor?.state.selection.$from.depth ? editor.state.selection.$from.node(1) : undefined;
  async function saveCopy() {
    if (!editor || copying.current) return;
    copying.current = true;
    const section = panel.current;
    if (section) section.inert = true;
    editor.setEditable(false, false);
    try {
      const title = (pages.find(p => p.id === id)?.title ?? 'Page').slice(0, 145) + ' (recovered)';
      const copy = copyAttempt.current ??= {
        id: crypto.randomUUID(), title,
        blocks: documentBlocks(editor.state.doc).map(block => ({ ...block, id: crypto.randomUUID() }))
      };
      const reply = await api.copy({ profile, ...copy });
      if (reply.ok) props.recover(copy.id); else setMessage(reply.message);
    } finally { if (section) section.inert = false; copying.current = false; if (!editor.isDestroyed) editor.setEditable(true, false); }
  }
  const toggle = (mark: string) => editor?.chain().focus().toggleMark(mark).run();
  const closeMenu = () => { setMenu(false); if (toolbarMenu.current) menuTrigger.current?.focus(); else editor?.view.focus(); };
  return <section ref={panel} className="document" aria-label="Page editor">
    <div className="editor-tools">
      <div className="editor-bar"><div role="group" aria-label="Text formatting">
        <button type="button" aria-label="Bold" onClick={() => toggle('bold')}><b>B</b></button>
        <button type="button" aria-label="Italic" onClick={() => toggle('italic')}><i>I</i></button>
        <button type="button" onClick={() => { if (editor) undo(editor.state, editor.view.dispatch); editor?.view.focus(); }}>Undo</button>
        <button type="button" onClick={() => { if (editor) redo(editor.state, editor.view.dispatch); editor?.view.focus(); }}>Redo</button>
        <button type="button" ref={menuTrigger} onClick={() => { toolbarMenu.current = true; setMenu(true); }}>Insert block</button>
        <button type="button" onClick={() => editor && moveBlock(editor, -1)} aria-label="Move block up">↑</button>
        <button type="button" onClick={() => editor && moveBlock(editor, 1)} aria-label="Move block down">↓</button>
      </div><span><span>Autosave</span> · <output aria-label="Save state">{save?.status ?? 'Saved'}</output></span></div>
      {menu && <BlockMenu close={closeMenu} select={kind => { setMenu(false); if (editor) insertBlock(editor, kind); }} />}
      {save?.error && <div role="alert" className="editor-error">{save.error === 'STALE'
        ? 'A newer revision exists. Your draft is still open.' : 'Save failed. Your draft is still open. ' + workspaceErrors[save.error]}{' '}
        {save.error === 'STALE' ? <button type="button" onClick={async () => {
          const reply = await api.read({ profile, id });
          if (reply.ok) setCompared(reply.data); else setMessage(workspaceErrors[reply.code]);
        }}>Compare saved version</button> : <button type="button" onClick={() => { void save.flush(true); }}>Retry save</button>}
        <button type="button" onClick={() => void saveCopy()}>Save as new page</button>
        <button type="button" onClick={() => props.recover()}>Discard draft and reload</button></div>}
      {message && <p role="status">{message}</p>}
      {compared && <section aria-label="Saved version"><h3>Saved revision {compared.revision}</h3>
        <pre>{compared.blocks.map(blockText).join('\n') || 'Empty page'}</pre>
        <button type="button" onClick={() => { setCompared(undefined); props.recover(id); }}>Use saved version</button>
        <button type="button" onClick={() => { setCompared(undefined); void save!.overwriteReviewed(compared.revision); }}>Save my draft over this revision</button>
      </section>}
    </div>
    <div ref={host} className="editor-host" />
    <div className="block-options">
      {activeNode?.type.name === 'task' && <label>Task state<select value={activeNode.attrs.state}
        onChange={e => editor?.chain().focus().updateAttributes('task', { state: e.target.value }).run()}>
        <option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option></select></label>}
      {activeNode?.type.name === 'heading' && <label>Heading level<select value={activeNode.attrs.level}
        onChange={e => editor?.chain().focus().updateAttributes('heading', { level: Number(e.target.value) }).run()}>
        {[1, 2, 3].map(n => <option key={n}>{n}</option>)}</select></label>}
      {activeNode?.type.name === 'table' && <><button type="button" onClick={() => editor && extendTable(editor, 'row')}>Add row</button>
        <button type="button" onClick={() => editor && extendTable(editor, 'column')}>Add column</button></>}
      <label>Link to page<select value={link} onChange={e => setLink(e.target.value)}>
        <option value="">Choose a page</option>{pages.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <button type="button" disabled={!link || !editor?.can().insertContent({ type: 'pageLink', attrs: { page: link } })}
        onClick={() => { editor?.chain().focus().insertContent({ type: 'pageLink', attrs: { page: link } }).run(); setLink(''); }}>Insert page link</button>
    </div>
    {initial.backlinks.length > 0 && <section aria-label="Backlinks" className="backlinks"><h3>Backlinks</h3>
      {initial.backlinks.map(p => <button key={p.id} type="button" onClick={() => props.openPage(p.id)}>{p.title}</button>)}</section>}
    {initial.review && <details className="review-tools"><summary>Review tools</summary><button type="button" disabled={save?.status !== 'Saved' || failOnce.current} onClick={() => {
      failOnce.current = true;
      editor?.view.focus();
      setMessage('Type a space followed by “retry proof” in the page body. When Autosave shows Error, choose Retry save.');
    }}>Simulate next write failure</button></details>}
  </section>;
}
export function DocumentEditor(props: Props) {
  const [doc, setDoc] = useState<EditorDocument>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { api, profile, id } = props;
  useEffect(() => {
    let active = true;
    void api.read({ profile, id }).then(reply => {
      if (!active) return;
      if (reply.ok) setDoc(reply.data); else setError(reply.message);
    }, () => { if (active) setError('Could not load the page body.'); });
    return () => { active = false; };
  }, [api, profile, id, attempt]);
  if (error) return <div role="alert">{error} <button onClick={() => { setError(''); setAttempt(n => n + 1); }}>Reload editor</button></div>;
  if (!doc) return <p role="status">Loading editor…</p>;
  return <EditorSession {...props} document={doc} />;
}
