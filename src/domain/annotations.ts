import { z } from 'zod';
import { PdfFault, pdfLimits, restrictedPdfMarkers } from './library';

export const extractionVersion = 'pdfjs-6.5.438/text-items-v1';
export const annotationLimits = { fragments: 32, rects: 128, quote: 8192, groupText: 16384, profileFragments: 20000, pageSize: 30, notePreview: 80, context: 32 } as const;
export const quarterTurn = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);
export type Rotation = z.infer<typeof quarterTurn>;
export const colour = z.enum(['amber', 'teal', 'violet']);
export const annotationOrder = z.enum(['reading', 'created', 'manual']);
export type AnnotationOrder = z.infer<typeof annotationOrder>;
export const sourceHash = z.string().regex(/^[a-f0-9]{64}$/);
const normal = z.number().min(0).max(1);
export const rectSchema = z.strictObject({ x: normal, y: normal, width: normal.positive(), height: normal.positive() })
  .refine(r => r.x + r.width <= 1.00000001 && r.y + r.height <= 1.00000001);
export type NormalRect = z.infer<typeof rectSchema>;
const allowedText = (text: string) => !/\p{Cs}/u.test(text) && !restrictedPdfMarkers.some(marker => text.includes(marker));
export const pageLabel = z.string().min(1).max(128).refine(allowedText);
export function displayLabel(labels: readonly string[] | null, index: number) {
  return labels?.[index] || String(index + 1);
}
export const verifiedPage = z.strictObject({ text: z.string().max(pdfLimits.pageText).refine(allowedText), label: pageLabel, rotation: quarterTurn });
export type VerifiedPage = z.infer<typeof verifiedPage>;
export const fragmentSchema = z.strictObject({
  pageIndex: z.int().min(0).max(pdfLimits.pages - 1), pageLabel, rotation: quarterTurn,
  start: z.int().min(0).max(pdfLimits.pageText), end: z.int().positive().max(pdfLimits.pageText),
  quote: z.string().min(1).max(annotationLimits.quote), prefix: z.string().max(annotationLimits.context),
  suffix: z.string().max(annotationLimits.context), rects: z.array(rectSchema).min(1).max(annotationLimits.rects),
});
export type Fragment = z.infer<typeof fragmentSchema>;
export const noteFields = z.strictObject({ note: z.string().max(4096).refine(allowedText), label: z.string().max(64).refine(allowedText), colour });
export type NoteFields = z.infer<typeof noteFields>;

/** Offsets are JavaScript UTF-16 units in PDF.js item order. Preserve every space and explicit line ending. */
export function extractRuns(items: readonly { str: string; hasEOL: boolean }[]) {
  const starts: number[] = [], parts: string[] = [];
  let length = 0;
  for (const item of items) {
    starts.push(length);
    const part = item.str + (item.hasEOL ? '\n' : '');
    parts.push(part); length += part.length;
  }
  return { text: parts.join(''), starts };
}

const splitsCharacter = (text: string, offset: number) => (text.codePointAt(offset - 1) ?? 0) > 0xffff;

export function textAnchor(text: string, start: number, end: number) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || end <= start ||
    end - start > annotationLimits.quote || splitsCharacter(text, start) || splitsCharacter(text, end) ||
    !text.slice(start, end).trim()) throw new PdfFault('ANCHOR');
  let before = Math.max(0, start - annotationLimits.context);
  let after = Math.min(text.length, end + annotationLimits.context);
  if (splitsCharacter(text, before)) before++;
  if (splitsCharacter(text, after)) after--;
  return { start, end, quote: text.slice(start, end), prefix: text.slice(before, start), suffix: text.slice(end, after) };
}

export function matchesAnchor(text: string, anchor: ReturnType<typeof textAnchor>) {
  try {
    const expected = textAnchor(text, anchor.start, anchor.end);
    return expected.quote === anchor.quote && expected.prefix === anchor.prefix && expected.suffix === anchor.suffix;
  } catch { return false; }
}

/** Both systems use a top-left origin relative to the crop box. The display is rotated clockwise. */
export function projectRect(rect: NormalRect, turn: Rotation): NormalRect {
  const { x, y, width, height } = rect;
  switch (turn) {
    case 90: return { x: 1 - y - height, y: x, width: height, height: width };
    case 180: return { x: 1 - x - width, y: 1 - y - height, width, height };
    case 270: return { x: y, y: 1 - x - width, width: height, height: width };
    default: return { x, y, width, height };
  }
}
export function canonicalRect(display: NormalRect, turn: Rotation): NormalRect {
  const r = projectRect(display, ((360 - turn) % 360) as Rotation);
  return { ...r, x: Math.max(0, r.x), y: Math.max(0, r.y) };
}
export function orderedFragments(input: readonly Fragment[]) {
  if (!input.length || input.length > annotationLimits.fragments || input.reduce((n, f) => n + f.quote.length, 0) > annotationLimits.groupText) throw new PdfFault('LIMIT');
  const order = [...input].sort((a, b) => a.pageIndex - b.pageIndex || a.start - b.start || a.rects[0]!.y - b.rects[0]!.y || a.rects[0]!.x - b.rects[0]!.x);
  for (const [index, f] of order.entries()) {
    const previous = order[index - 1];
    if (f.end - f.start !== f.quote.length || !f.quote.trim() || (previous?.pageIndex === f.pageIndex && previous.end > f.start)) throw new PdfFault('ANCHOR');
  }
  return order;
}
