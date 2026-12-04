import { mkdtempSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createSyntheticProfile } from '../../src/main/profile';

it('refuses a linked temporary parent before creating any profile data', () => {
  const root = mkdtempSync(join(tmpdir(), 'researchos-guard-'));
  try {
    const target = join(root, 'fixture');
    const alias = join(root, 'alias');
    mkdirSync(target);
    symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => createSyntheticProfile(alias, [])).toThrow();
    expect(readdirSync(target)).toEqual([]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it('recognises an existing protected root reached under another name', () => {
  const root = mkdtempSync(join(tmpdir(), 'researchos-guard-'));
  try {
    const protectedRoot = join(root, 'protected');
    const target = join(root, 'fixture');
    mkdirSync(target);
    symlinkSync(target, protectedRoot, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => createSyntheticProfile(target, [protectedRoot])).toThrow('external temporary directory');
    expect(readdirSync(target)).toEqual([]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
