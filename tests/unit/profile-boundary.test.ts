import { mkdirSync, readdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { createDesktopProfile, createSyntheticProfile, systemTempDirectory } from '../../src/main/profile';

it('refuses an out-of-root profile request before looking up any candidate components', () => {
  const outside = join(dirname(systemTempDirectory()), 'researchos-missing-check', 'nest');
  expect(() => createSyntheticProfile(outside, [])).toThrow('external temporary directory');
  expect(() => createDesktopProfile(systemTempDirectory(), [])).toThrow('Invalid review parent');
});

it('refuses a linked temporary parent before creating any profile data', () => {
  const outer = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  const root = outer.directory;
  try {
    const target = join(root, 'fixture');
    const alias = join(root, 'alias');
    mkdirSync(target);
    symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => createSyntheticProfile(alias, [])).toThrow();
    expect(readdirSync(target)).toEqual([]);
  } finally { outer.remove(); }
});

it('recognises an existing protected root reached under another name', () => {
  const outer = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  const root = outer.directory;
  try {
    const protectedRoot = join(root, 'protected');
    const target = join(root, 'fixture');
    mkdirSync(target);
    symlinkSync(target, protectedRoot, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => createSyntheticProfile(target, [protectedRoot])).toThrow('external temporary directory');
    expect(readdirSync(target)).toEqual([]);
  } finally { outer.remove(); }
});
