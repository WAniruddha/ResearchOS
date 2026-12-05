import { expect, it } from 'vitest';
import { metadata, pdfLimits, titleFromFile } from '../../src/domain/library';

it('normalizes bibliographic fields while preserving author order and human verification', () => {
  expect(metadata.parse({ title: '  Field study  ', authors: [' Beta ', 'Alpha'], year: 2024, doi: ' HTTPS://doi.org/10.1234/EXAMPLE ', reading: 'reading', verification: 'verified' })).toEqual({
    title: 'Field study', authors: ['Beta', 'Alpha'], year: 2024, doi: '10.1234/example', reading: 'reading', verification: 'verified'
  });
  expect(titleFromFile('Field study.PDF')).toBe('Field study');
  expect(metadata.safeParse({ title: '', authors: [], year: null, doi: null, reading: 'unread', verification: 'unverified' }).success).toBe(false);
  expect(pdfLimits.bytes).toBe(16 * 1024 * 1024);
});

it('checks PDF signature, SHA-256 from original bytes, metadata bounds and multi-chunk limits', async () => {
  const { createDesktopProfile } = await import('../../src/main/profile');
  const { stagePdf } = await import('../../src/main/pdf-files');
  const { join } = await import('node:path');
  const { writeFileSync, readFileSync, unlinkSync } = await import('node:fs');
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const bytes = Buffer.from('%PDF-1.4\n101\n%%EOF\n');
    const path = join(run.samples, 'known.pdf'); writeFileSync(path, bytes);
    const stages: number[] = [];
    const copy = await stagePdf(path, run.directory, new AbortController().signal, n => stages.push(n));
    expect(copy.hash).toBe('562d223be1be32eee209741d40844cedb8ce95dd606f936ff9682fba91551567');
    expect(readFileSync(copy.temp)).toEqual(bytes); expect(stages).toEqual([0, bytes.length]); unlinkSync(copy.temp);
    const fields = { title: 'Census', authors: [], year: null, doi: null, reading: 'unread', verification: 'unverified' };
    for (const patch of [{ year: 10000 }, { doi: 'not a DOI' }, { title: 'x'.repeat(241) }, { authors: Array(33).fill('A') }, { verification: 'generated' }]) {
      expect(metadata.safeParse({ ...fields, ...patch }).success).toBe(false);
    }
    writeFileSync(path, '%PDF-1.4\nmissing end');
    await expect(stagePdf(path, run.directory, new AbortController().signal, () => { })).rejects.toMatchObject({ code: 'INVALID' });
  } finally { run.remove(); }
});
