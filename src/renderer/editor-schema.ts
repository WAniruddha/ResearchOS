import { Editor, Extension, Mark, Node, type JSONContent } from '@tiptap/core';
import { closeHistory, history, redo, undo } from '@tiptap/pm/history';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { uuid } from '../contracts/pages';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { Fragment, Slice, type Node as PMNode, type DOMOutputSpec } from '@tiptap/pm/model';
import katex from 'katex';
import { type Block, type Run } from '../domain/document';

type Kind = Block['kind'];
export const blockNames: Record<Kind, string> = {
  paragraph: 'Paragraph', heading: 'Heading', bullet: 'Bullet list', numbered: 'Numbered list',
  task: 'Checklist', quote: 'Quote', code: 'Code', equation: 'Equation', table: 'Table',
};
const newId = () => crypto.randomUUID();
function inlineJSON(runs: Run[]): JSONContent[] {
  return runs.map(run => 'page' in run ? { type: 'pageLink', attrs: { page: run.page } } : {
    type: 'text', text: run.text, marks: [
      ...(run.bold ? [{ type: 'bold' }] : []), ...(run.italic ? [{ type: 'italic' }] : []),
    ],
  });
}
export function editorJSON(blocks: Block[]): JSONContent {
  const content = blocks.map((block): JSONContent => {
    const attrs = { id: block.id };
    if (block.kind === 'table') return {
      type: 'table', attrs, content: block.rows.map(row => ({
        type: 'row', content: row.map(text => ({ type: 'cell', content: text ? [{ type: 'text', text }] : [] })),
      }))
    };
    return {
      type: block.kind, attrs: {
        ...attrs, ...('state' in block ? { state: block.state } : {}),
        ...('level' in block ? { level: block.level } : {})
      }, content: inlineJSON(block.runs)
    };
  });
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph', attrs: { id: newId() } }] };
}
export function documentBlocks(doc: PMNode): Block[] {
  const result: Block[] = [];
  doc.forEach(node => {
    const id: string = node.attrs.id;
    const kind = node.type.name as Kind;
    if (kind === 'table') {
      const rows: string[][] = [];
      node.forEach(row => { const cells: string[] = []; row.forEach(cell => cells.push(cell.textContent)); rows.push(cells); });
      result.push({ kind, id, rows });
      return;
    }
    if (kind === 'code' || kind === 'equation') {
      result.push({ id, kind, runs: node.textContent ? [{ text: node.textContent }] : [] });
      return;
    }
    const runs: Run[] = [];
    node.forEach(child => {
      if (child.type.name === 'pageLink') runs.push({ page: child.attrs.page });
      else if (child.text) runs.push({
        text: child.text,
        ...(child.marks.some(mark => mark.type.name === 'bold') ? { bold: true as const } : {}),
        ...(child.marks.some(mark => mark.type.name === 'italic') ? { italic: true as const } : {})
      });
    });
    if (kind === 'heading') result.push({ id, kind, runs, level: node.attrs.level });
    else if (kind === 'task') result.push({ id, kind, runs, state: node.attrs.state });
    else result.push({ id, kind, runs });
  });
  return result;
}

const attributes = () => ({ id: { default: null, rendered: false, parseHTML: () => null, keepOnSplit: false } });
const tags = { paragraph: 'p', heading: 'h2', bullet: 'ul', numbered: 'ol', quote: 'blockquote', code: 'pre' } as const;
function textBlock(kind: keyof typeof tags) {
  return Node.create({
    name: kind, group: 'block', content: kind === 'code' ? 'text*' : 'inline*',
    code: kind === 'code', marks: kind === 'code' ? '' : undefined,
    addAttributes: () => ({ ...attributes(), ...(kind === 'heading' ? { level: { default: 2, rendered: false } } : {}) }),
    parseHTML: () => kind === 'heading' ? ([1, 2, 3] as const).map(level => ({ tag: 'h' + level, attrs: { level } })) : [{ tag: tags[kind] }],
    renderHTML: ({ node }): DOMOutputSpec => {
      const attrs = { 'data-block': node.attrs.id };
      if (kind === 'heading') return ['h' + node.attrs.level, attrs, 0];
      if (kind === 'bullet' || kind === 'numbered') return [tags[kind], attrs, ['li', 0]];
      if (kind === 'code') return ['pre', attrs, ['code', 0]];
      return [tags[kind], attrs, 0];
    },
  });
}
const task = Node.create({
  name: 'task', group: 'block', content: 'inline*',
  addAttributes: () => ({ ...attributes(), state: { default: 'todo', rendered: false } }),
  renderHTML: () => ['div', { class: 'task-line' }, ['span', 0]],
  addNodeView: () => ({ node, editor, getPos }) => {
    const dom = document.createElement('div');
    dom.className = 'task-line';
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.contentEditable = 'false'; toggle.setAttribute('role', 'checkbox');
    const contentDOM = document.createElement('span');
    dom.append(toggle, contentDOM);
    const update = (next: PMNode) => {
      if (next.type !== node.type) return false;
      dom.dataset.block = next.attrs.id;
      const state = next.attrs.state;
      toggle.setAttribute('aria-label', 'Task status');
      toggle.setAttribute('aria-checked', state === 'doing' ? 'mixed' : String(state === 'done'));
      return true;
    };
    update(node);
    toggle.onclick = () => {
      const pos = getPos();
      if (pos === undefined) return;
      const found = editor.state.doc.nodeAt(pos);
      if (found) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, {
        ...found.attrs, state: found.attrs.state === 'done' ? 'todo' : 'done',
      }));
    };
    return {
      dom, contentDOM, update, stopEvent: event => toggle.contains(event.target as HTMLElement),
      ignoreMutation: m => m.type !== 'selection' && !contentDOM.contains(m.target)
    };
  },
});
const equation = Node.create({
  name: 'equation', group: 'block', content: 'text*', marks: '', addAttributes: attributes,
  renderHTML: () => ['div', { class: 'equation' }, 0],
  addNodeView: () => ({ node }) => {
    const dom = document.createElement('div');
    dom.className = 'equation';
    const contentDOM = document.createElement('div');
    contentDOM.className = 'equation-source';
    const preview = document.createElement('div');
    preview.contentEditable = 'false'; preview.setAttribute('aria-label', 'Equation preview');
    dom.append(contentDOM, preview);
    const update = (next: PMNode) => {
      if (next.type !== node.type) return false;
      dom.dataset.block = next.attrs.id;
      const value = next.textContent;
      try {
        if (value.length > 2048) throw new Error();
        if (value) {
          katex.render(value, preview, { output: 'mathml', trust: false, strict: 'error', throwOnError: true, maxExpand: 100, maxSize: 8 });
          // Chromium maps a lone identifier to a mathematical Unicode glyph that minimal system fonts can lack.
          for (const identifier of preview.querySelectorAll('mi:not([mathvariant])')) {
            if (Array.from(identifier.textContent ?? '').length === 1) identifier.classList.add('equation-variable');
          }
        } else preview.textContent = 'Type a LaTeX equation';
      } catch { preview.textContent = 'Check the equation syntax'; }
      return true;
    };
    update(node);
    return { dom, contentDOM, update, ignoreMutation: m => m.type !== 'selection' &&
      (preview.contains(m.target) || (m.target === dom && m.type === 'attributes')) };
  },
});
function formatMark(name: 'bold' | 'italic', tag: string) {
  return Mark.create({
    name, parseHTML: () => [{ tag }], renderHTML: () => [tag, 0],
    addKeyboardShortcuts() { return { [name === 'bold' ? 'Mod-b' : 'Mod-i']: () => this.editor.commands.toggleMark(name) }; }
  });
}
export function extensions(title: (id: string) => string | undefined, open: (id: string) => void) {
  const link = Node.create({
    name: 'pageLink', group: 'inline', inline: true, atom: true, selectable: true,
    addAttributes: () => ({ page: { default: null, rendered: false, parseHTML: (element: HTMLElement) => element.dataset.workspaceLink ?? null } }),
    parseHTML: () => [{
      tag: 'span[data-workspace-link]', getAttrs: element => {
        const value = (element as HTMLElement).dataset.workspaceLink;
        return uuid.safeParse(value).success ? { page: value } : false;
      }
    }],
    renderHTML: ({ node }) => ['span', { class: 'page-link', 'data-workspace-link': node.attrs.page }, title(node.attrs.page) ?? 'Broken link'],
    addNodeView: () => ({ node }) => {
      const dom = document.createElement('span');
      dom.contentEditable = 'false'; dom.tabIndex = 0; dom.className = 'page-link';
      dom.dataset.page = node.attrs.page; dom.setAttribute('role', 'link');
      dom.textContent = title(node.attrs.page) ?? 'Broken link';
      dom.onclick = () => open(node.attrs.page);
      dom.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); open(node.attrs.page); } };
      return { dom, stopEvent: e => e.type === 'click' || e.type === 'keydown' };
    },
  });
  return [
    Node.create({ name: 'doc', topNode: true, content: 'block+' }),
    Node.create({ name: 'text', group: 'inline' }),
    ...Object.keys(tags).map(kind => textBlock(kind as keyof typeof tags)), task, equation, link,
    Node.create({
      name: 'table', group: 'block', content: 'row+', isolating: true, addAttributes: attributes,
      renderHTML: ({ node }) => ['table', { 'data-block': node.attrs.id }, ['tbody', 0]]
    }),
    Node.create({ name: 'row', content: 'cell+', renderHTML: () => ['tr', 0] }),
    Node.create({ name: 'cell', content: 'text*', marks: '', isolating: true, renderHTML: () => ['td', 0] }),
    formatMark('bold', 'strong'), formatMark('italic', 'em'),
    Extension.create({
      name: 'workspaceHistory',
      priority: 110,
      addProseMirrorPlugins: () => [history(), new Plugin({
        props: {
          transformPasted(slice, view) {
            const normalLinks = (fragment: Fragment): Fragment => {
              const nodes: PMNode[] = [];
              fragment.forEach(node => {
                if (node.type.name === 'pageLink' && !title(node.attrs.page)) nodes.push(view.state.schema.text('Broken link'));
                else nodes.push(node.isLeaf ? node : node.copy(normalLinks(node.content)));
              });
              return Fragment.fromArray(nodes);
            };
            return new Slice(normalLinks(slice.content), slice.openStart, slice.openEnd);
          },
          decorations(state) {
            const ordered: Decoration[] = [];
            let number = 0;
            state.doc.forEach((node, pos) => {
              if (node.type.name !== 'numbered') { number = 0; return; }
              ordered.push(Decoration.node(pos, pos + node.nodeSize, { start: String(++number) }));
            });
            return DecorationSet.create(state.doc, ordered);
          },
        },
        appendTransaction(transactions, _old, state) {
          if (!transactions.some(t => t.docChanged)) return;
          const ids = new Set<string>();
          const tr = state.tr;
          state.doc.forEach((node, pos) => {
            let id = node.attrs.id;
            if (!id || ids.has(id)) { id = newId(); tr.setNodeMarkup(pos, undefined, { ...node.attrs, id }); }
            ids.add(id);
          });
          return tr.docChanged ? tr : undefined;
        },
      })],
      addKeyboardShortcuts() {
        return {
          Enter: () => {
            const { state, view } = this.editor;
            const pos = state.selection.$from;
            if (!state.selection.empty || pos.depth !== 1 || !pos.parent.isTextblock) return false;
            const node = pos.parent;
            const list = ['numbered', 'bullet', 'task'].includes(node.type.name);
            const tr = state.tr;
            if (node.content.size && pos.parentOffset === 0 && node.type.name !== 'code') {
              const type = list ? node.type : state.schema.nodes.paragraph!;
              const empty = type.create({ id: newId() });
              tr.insert(pos.before(1), empty);
              tr.setSelection(TextSelection.create(tr.doc, pos.pos + empty.nodeSize));
            } else if (list && node.content.size) {
              tr.split(pos.pos, 1, [{ type: node.type, attrs: { ...node.attrs, id: newId(), ...(node.type.name === 'task' ? { state: 'todo' } : {}) } }]);
            } else if (list) {
              tr.setNodeMarkup(pos.before(1), state.schema.nodes.paragraph!, { id: node.attrs.id });
            } else return false;
            view.dispatch(closeHistory(tr).scrollIntoView());
            return true;
          }, 'Mod-z': () => undo(this.editor.state, this.editor.view.dispatch),
          'Mod-Shift-z': () => redo(this.editor.state, this.editor.view.dispatch),
          'Mod-y': () => redo(this.editor.state, this.editor.view.dispatch)
        };
      },
    }),
  ];
}
export function insertBlock(editor: Editor, kind: Kind) {
  const { state } = editor;
  const pos = state.selection.$from;
  if (pos.depth < 1) return;
  const old = pos.node(1);
  const replace = old.isTextblock && !old.content.size;
  const id = replace ? old.attrs.id : newId();
  const block: Block = kind === 'table' ? { id, kind, rows: [['', ''], ['', '']] } :
    kind === 'heading' ? { id, kind, level: 2, runs: [] } :
      kind === 'task' ? { id, kind, state: 'todo', runs: [] } : { id, kind, runs: [] };
  const next = state.schema.nodeFromJSON(editorJSON([block]).content![0]!);
  const start = replace ? pos.before(1) : pos.after(1);
  const tr = state.tr.replaceWith(start, replace ? pos.after(1) : start, next);
  tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)));
  editor.view.dispatch(closeHistory(tr).scrollIntoView()); editor.view.focus();
}
export function moveBlock(editor: Editor, direction: number) {
  const pos = editor.state.selection.$from;
  const index = pos.index(0);
  const other = index + direction;
  const blocks = Array.from(editor.state.doc.content.content);
  if (other < 0 || other >= blocks.length) return;
  const [block] = blocks.splice(index, 1);
  blocks.splice(other, 0, block!);
  const tr = editor.state.tr.replaceWith(0, editor.state.doc.content.size, blocks);
  const start = blocks.slice(0, other).reduce((size, node) => size + node.nodeSize, 0);
  tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)));
  editor.view.dispatch(closeHistory(tr).scrollIntoView()); editor.view.focus();
}
export function extendTable(editor: Editor, dimension: 'row' | 'column') {
  const pos = editor.state.selection.$from;
  if (pos.depth < 1 || pos.node(1).type.name !== 'table') return;
  const table = pos.node(1);
  const rows = Array.from(table.content.content);
  const schema = editor.state.schema;
  if (dimension === 'row' && rows.length < 40) {
    rows.push(schema.nodes.row!.create(null, Array.from({ length: rows[0]!.childCount }, () => schema.nodes.cell!.create())));
  } else if (dimension === 'column' && rows[0]!.childCount < 12) {
    rows.forEach((row, i) => { rows[i] = row.type.create(null, [...row.content.content, schema.nodes.cell!.create()]); });
  } else return;
  editor.view.dispatch(editor.state.tr.replaceWith(pos.before(1), pos.after(1), table.type.create(table.attrs, rows)));
  editor.view.focus();
}
