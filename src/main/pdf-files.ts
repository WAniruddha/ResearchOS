import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readSync, unlinkSync, writeSync } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { PdfFault, pdfLimits, restrictedPdfMarkers } from '../domain/library';
import { checkedDirectory } from './profile';
import { privateDirectory, regularFile } from './storage-paths';

const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
export function aborted(signal: AbortSignal) { if (signal.aborted) throw new PdfFault('CANCELLED'); }
export const blobName = (hash: string) => {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new PdfFault('UNAVAILABLE');
  return hash + '.pdf';
};
export function blobDirectory(profile: string) { return privateDirectory(join(privateDirectory(profile), 'blobs'), true); }

export async function stagePdf(path: string, directory: string, signal: AbortSignal, moved: (done: number, total: number) => void) {
  checkedDirectory(dirname(path));
  const name = basename(path);
  if (!/\.pdf$/i.test(name) || /[:\p{Cc}]/u.test(name) || /(?:^|[\W_])restricted(?:[\W_]|$)/i.test(path)) throw new PdfFault('DENIED');
  const entry = lstatSync(path, { bigint: true });
  if (!entry.isFile() || entry.nlink !== 1n) throw new PdfFault('DENIED');
  if (entry.size > pdfLimits.bytes) throw new PdfFault('LIMIT');
  if (entry.size < 8) throw new PdfFault('INVALID');
  const source = await open(path, readFlags);
  const temp = join(privateDirectory(directory), 'stage-' + randomUUID());
  try {
    const validate = async () => {
      const actual = await source.stat({ bigint: true });
      if (!actual.isFile() || actual.dev !== entry.dev || actual.ino !== entry.ino || actual.size !== entry.size ||
        actual.ctimeNs !== entry.ctimeNs || actual.nlink !== 1n) throw new PdfFault('DENIED');
    };
    await validate();
    const target = await open(temp, 'wx', 0o600);
    try {
      const digest = createHash('sha256'), chunk = Buffer.alloc(pdfLimits.chunk);
      const size = Number(entry.size);
      let done = 0;
      let tail = Buffer.alloc(0);
      const markers = restrictedPdfMarkers.map(m => Buffer.from(m));
      moved(0, size);
      while (done < size) {
        aborted(signal);
        const { bytesRead } = await source.read(chunk, 0, Math.min(chunk.length, size - done), done);
        if (!bytesRead || (!done && !chunk.subarray(0, bytesRead).toString('latin1', 0, 5).startsWith('%PDF-'))) throw new PdfFault('INVALID');
        const current = chunk.subarray(0, bytesRead);
        const window = Buffer.concat([tail, current]);
        if (markers.some(marker => window.includes(marker))) throw new PdfFault('DENIED');
        tail = Buffer.from(window.subarray(-1024));
        digest.update(current);
        let written = 0;
        while (written < bytesRead) {
          const part = await target.write(chunk, written, bytesRead - written, done + written);
          if (!part.bytesWritten) throw new PdfFault('UNAVAILABLE');
          written += part.bytesWritten;
        }
        done += bytesRead; moved(done, size);
      }
      if (!/%%EOF[\x00\t\r\n ]*$/.test(tail.toString('latin1'))) throw new PdfFault('INVALID');
      await validate(); aborted(signal); await target.sync();
      return { temp, hash: digest.digest('hex'), size };
    } finally { await target.close(); }
  } catch (error) { await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; }); throw error; }
  finally { await source.close(); }
}

// Hash and optionally copy from the same bounded descriptor. Snapshots never share a mutable inode.
export function checkedBlob(path: string, size: number, hash: string, destination?: string) {
  if (size < 1 || size > pdfLimits.bytes || regularFile(path, true)!.size !== size) throw new PdfFault('UNAVAILABLE');
  const fd = openSync(path, readFlags);
  let out: number | undefined;
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n || before.size !== BigInt(size)) throw new PdfFault('UNAVAILABLE');
    if (destination) out = openSync(destination, 'wx', 0o600);
    const digest = createHash('sha256'), chunk = Buffer.alloc(Math.min(size, pdfLimits.chunk));
    for (let offset = 0; offset < size;) {
      const n = readSync(fd, chunk, 0, Math.min(size - offset, chunk.length), offset);
      if (!n) throw new PdfFault('UNAVAILABLE');
      digest.update(chunk.subarray(0, n));
      if (out !== undefined) for (let j = 0; j < n;) {
        const written = writeSync(out, chunk, j, n - j);
        if (!written) throw new PdfFault('UNAVAILABLE');
        j += written;
      }
      offset += n;
    }
    if (digest.digest('hex') !== hash || before.ctimeNs !== fstatSync(fd, { bigint: true }).ctimeNs) throw new PdfFault('UNAVAILABLE');
    if (out !== undefined) fsyncSync(out);
    return before;
  } finally { if (out !== undefined) closeSync(out); closeSync(fd); }
}
export function readBlobRange(path: string, offset: number, size: number, identity: ReturnType<typeof checkedBlob>) {
  const fd = openSync(path, readFlags);
  try {
    const matches = () => { const s = fstatSync(fd, { bigint: true }); return s.ino === identity.ino && s.dev === identity.dev && s.nlink === 1n && s.ctimeNs === identity.ctimeNs; };
    const n = Math.min(size - offset, pdfLimits.chunk);
    if (!matches() || n < 1) throw new PdfFault('UNAVAILABLE');
    const bytes = new Uint8Array(n);
    if (readSync(fd, bytes, 0, n, offset) !== n || !matches()) throw new PdfFault('UNAVAILABLE');
    return bytes;
  } finally { closeSync(fd); }
}
export function removeManaged(path: string) { if (regularFile(path, false)) unlinkSync(path); }

export type StagedPdf = Awaited<ReturnType<typeof stagePdf>>;
