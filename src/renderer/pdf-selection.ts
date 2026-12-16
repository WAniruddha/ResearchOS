import { annotationLimits, canonicalRect, extractRuns, matchesAnchor, textAnchor, type Fragment, type NormalRect, type Rotation } from '../domain/annotations';
import { TextLayer, type PDFPageProxy } from 'pdfjs-dist';
import { PdfFault } from '../domain/library';

export interface SelectablePage {
  index: number;
  label: string;
  intrinsic: Rotation;
  rotation: Rotation;
  text: string;
  spans: { node: Text; start: number }[];
  canvas: HTMLElement;
  layer: HTMLElement;
}

export async function mapTextLayer(pdfPage: PDFPageProxy, label: string, rotation: Rotation, canvas: HTMLElement, layer: HTMLElement, active: () => boolean) {
  const viewport = pdfPage.getViewport({ scale: 1, rotation });
  const content = await pdfPage.getTextContent();
  if (!active()) return;
  layer.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));
  const text = new TextLayer({ textContentSource: content, container: layer, viewport });
  await text.render();
  if (!active()) return;
  const items = content.items.filter(item => 'str' in item), exact = extractRuns(items);
  const spans: SelectablePage['spans'] = [];
  items.forEach((item, i) => {
    if (!item.str) return;
    const node = text.textDivs[i]?.firstChild;
    if (!(node instanceof Text) || node.data !== item.str) throw new PdfFault('ANCHOR');
    spans.push({ node, start: exact.starts[i]! });
  });
  return { index: pdfPage.pageNumber - 1, label, intrinsic: pdfPage.rotate as Rotation, rotation, text: exact.text, spans, canvas, layer };
}

function relativeRect(box: DOMRect, sheet: DOMRect): NormalRect | undefined {
  const left = Math.max(0, (box.left - sheet.left) / sheet.width);
  const top = Math.max(0, (box.top - sheet.top) / sheet.height);
  const right = Math.min(1, (box.right - sheet.left) / sheet.width);
  const bottom = Math.min(1, (box.bottom - sheet.top) / sheet.height);
  if (right > left && bottom > top) return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Measure the selected glyph range, including partial first and last text items. */
export function fragmentAt(page: SelectablePage, start: number, end: number): Fragment {
  const anchor = textAnchor(page.text, start, end);
  const rects: NormalRect[] = [], sheet = page.canvas.getBoundingClientRect();
  for (const span of page.spans) {
    const from = Math.max(0, start - span.start), to = Math.min(span.node.length, end - span.start);
    if (to <= from) continue;
    const range = document.createRange();
    range.setStart(span.node, from); range.setEnd(span.node, to);
    for (const rect of range.getClientRects()) {
      const display = relativeRect(rect, sheet);
      if (display) rects.push(canonicalRect(display, page.rotation));
      if (rects.length > annotationLimits.rects) throw new PdfFault('LIMIT');
    }
  }
  if (!rects.length) throw new PdfFault('ANCHOR');
  return { pageIndex: page.index, pageLabel: page.label, rotation: page.intrinsic, ...anchor, rects };
}

export function selectedFragments(selection: Selection, pages: readonly SelectablePage[]) {
  if (selection.isCollapsed || selection.rangeCount !== 1) return [];
  const range = selection.getRangeAt(0);
  if (![range.startContainer, range.endContainer].every(node => pages.some(p => p.layer.contains(node)))) return [];
  const fragments: Fragment[] = [];
  for (const page of pages) {
    let first: number | undefined, last = 0;
    for (const { node, start } of page.spans) {
      if (!range.intersectsNode(node)) continue;
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.length;
      if (to <= from) continue;
      first ??= start + from;
      last = start + to;
    }
    if (first !== undefined && page.text.slice(first, last).trim()) fragments.push(fragmentAt(page, first, last));
  }
  return fragments;
}

export function geometryMatches(page: SelectablePage, fragment: Fragment) {
  if (page.label !== fragment.pageLabel || page.intrinsic !== fragment.rotation || !matchesAnchor(page.text, fragment)) return false;
  try {
    const rects = fragmentAt(page, fragment.start, fragment.end).rects;
    return rects.length === fragment.rects.length && rects.every((r, i) => {
      const saved = fragment.rects[i]!;
      return (['x', 'y', 'width', 'height'] as const).every(key => Math.abs(r[key] - saved[key]) < .006);
    });
  } catch { return false; }
}
