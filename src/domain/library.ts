import { z } from 'zod';

export const restrictedPdfMarkers = ['RO_SYNTH_RESTRICTED_9482', 'SYNTHETIC-RESTRICTED-101'] as const;
export const pdfLimits = {
  imagePixels: 40_000_000, bytes: 16 * 1024 * 1024, chunk: 64 * 1024, pages: 512, pageText: 65536,
  text: 2 * 1024 * 1024, sources: 500, storage: 256 * 1024 * 1024, hits: 50
} as const;
const clean = (limit: number) => z.string().max(limit).trim().min(1).regex(/^[^\p{Cc}]+$/u);
export const metadata = z.strictObject({
  title: clean(240), authors: z.array(clean(120)).max(32), year: z.int().min(1).max(9999).nullable(),
  doi: z.string().max(240).trim().transform(value => value.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '').toLowerCase())
    .pipe(z.string().regex(/^10\.\d{4,9}\/[^\s\p{Cc}]+$/u)).nullable(),
  reading: z.enum(['unread', 'reading', 'read']), verification: z.enum(['unverified', 'verified']),
});
export type Metadata = z.infer<typeof metadata>;
export function titleFromFile(name: string) {
  return name.replace(/\.pdf$/i, '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 240).trim() || 'Untitled paper';
}
export const pdfErrors = {
  ANCHOR: 'The selected passage could not be verified against the original.',
  SOURCE: 'The original PDF is missing or its SHA-256 does not match.',
  DENIED: 'PDF operation unavailable.', STALE: 'The paper or profile changed. Reload the library.',
  BUSY: 'Another workspace operation is in progress.', CANCELLED: 'Import cancelled.',
  SESSION_LIMIT: 'Close and reopen ResearchOS to import again. This window has reached its import receipt limit.',
  ARCHIVED: 'Duplicate PDF. The existing paper is archived and remains outside search.',
  INVALID: 'This PDF is damaged, encrypted or unreadable.', LIMIT: 'This PDF exceeds a library size, page or text limit.',
  UNAVAILABLE: 'The local PDF store is unavailable.', CONFLICT: 'Another paper already uses that DOI.',
} as const;
export class PdfFault extends Error {
  constructor(readonly code: keyof typeof pdfErrors) { super(pdfErrors[code]); }
}
