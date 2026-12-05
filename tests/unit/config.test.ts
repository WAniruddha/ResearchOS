import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { infoChannel, replySchema } from '../../src/contracts/desktop';
import { createSyntheticProfile, systemTempDirectory } from '../../src/main/profile';
import { bundledAsset, desktopRequest, entryURL } from '../../src/main/policy';
import { SampleAccess } from '../../src/main/samples';

const info = { profile: 'R05 synthetic', version: '0.1.2', revision: 'a'.repeat(40) } as const;

it('omits the optional icon URL from the offline Windows installer manifest', () => {
  const require = createRequire(import.meta.url);
  const forge = require('../../forge.config.js');
  const squirrel = forge.makers.find((maker: { name: string }) => maker.name === '@electron-forge/maker-squirrel');
  const manifest = squirrel.config.nuspecTemplate ?? require.resolve('electron-winstaller/template.nuspectemplate');
  expect(readFileSync(manifest, 'utf8')).not.toMatch(/<iconUrl\b/i);
});

describe('read-only desktop boundary', () => {
  it('accepts exactly the bundled top frame and an empty argument list', () => {
    const samples = new SampleAccess('unused');
    const getInfo = (trusted: boolean, url: string | undefined, args: unknown[]) =>
      desktopRequest(trusted, url, infoChannel, args, info, samples);
    expect(getInfo(true, entryURL, [])).toEqual({ ok: true, data: info });
    expect(getInfo(false, entryURL, [])).toEqual({ ok: false, code: 'DENIED', message: 'Operation unavailable.' });
    expect(getInfo(true, entryURL + 'frame', []).ok).toBe(false);
    expect(getInfo(true, undefined, []).ok).toBe(false);
    expect(getInfo(true, entryURL, ['unexpected']).ok).toBe(false);
  });
  it('accepts only expected identity fields and the synthetic profile', () => {
    expect(replySchema.safeParse({ ok: true, data: info }).success).toBe(true);
    for (const data of [{ ...info, profile: 'normal' }, { ...info, path: 'sample' }, { ...info, revision: '' }]) {
      expect(replySchema.safeParse({ ok: true, data }).success).toBe(false);
    }
  });
  it('serves the shell and lazy editor through exact bundled GET names', () => {
    expect(['', 'app.js', 'app.css', 'DocumentEditor.js'].map(path => bundledAsset('GET', entryURL + path)?.name))
      .toEqual(['index.html', 'app.js', 'app.css', 'DocumentEditor.js']);
    for (const url of ['file:///synthetic.txt', 'https://example.invalid/', entryURL + 'private', entryURL + 'Untrusted.js', entryURL + 'app.js?other']) {
      expect(bundledAsset('GET', url)).toBeUndefined();
    }
    expect(bundledAsset('GET', entryURL + 'fonts/KaTeX_Math-Italic.woff2')).toEqual({
      name: 'fonts/KaTeX_Math-Italic.woff2', type: 'font/woff2',
    });
    for (const path of ['fonts/something.woff2', 'fonts/KaTeX_Math-Italic.js', 'fonts/KaTeX_Math-Italic.woff2?v=1']) {
      expect(bundledAsset('GET', entryURL + path)).toBeUndefined();
    }
    expect(bundledAsset('POST', entryURL + 'fonts/KaTeX_Math-Italic.woff2')).toBeUndefined();
    expect(bundledAsset('POST', entryURL)).toBeUndefined();
  });
});

it('allocates unique disposable directories and refuses a root inside the project', () => {
  const outer = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  const base = outer.directory;
  try {
    expect(() => createSyntheticProfile(base, [base])).toThrow('external temporary directory');
    const first = createSyntheticProfile(base, []);
    const second = createSyntheticProfile(base, []);
    expect(first.directory).not.toBe(second.directory);
    expect(existsSync(first.session)).toBe(true);
    first.remove();
    expect(existsSync(first.directory)).toBe(false);
    expect(existsSync(second.directory)).toBe(true);
    second.remove();
  } finally { outer.remove(); }
});
