import { linkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { SampleAccess } from '../../src/main/samples';
import { createSyntheticProfile, systemTempDirectory } from '../../src/main/profile';
import { desktopRequest, entryURL } from '../../src/main/policy';
import { infoChannel, inspectSampleChannel, requestSampleChannel } from '../../src/contracts/desktop';

const fixtures: ReturnType<typeof createSyntheticProfile>[] = [];
function fixture() {
  const profile = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  fixtures.push(profile);
  const root = profile.samples;
  writeFileSync(join(root, 'public.txt'), 'Quartz reference sample.\n');
  return root;
}
afterEach(() => {
  for (const profile of fixtures.splice(0)) profile.remove();
});

it('issues a one-use grant for the public sample and refuses a restricted sample before opening a file', () => {
  const root = fixture();
  const samples = new SampleAccess(root);
  const reply = samples.request('public');
  expect(reply.ok).toBe(true);
  if (!reply.ok) throw new Error('Expected a public sample grant.');
  expect(samples.inspect(reply.data.handle)).toEqual({ ok: true, data: { bytes: 25 } });
  expect(samples.inspect(reply.data.handle)).toEqual({ ok: false, code: 'DENIED', message: 'Operation unavailable.' });
  rmSync(root, { recursive: true });
  expect(samples.request('restricted')).toEqual({ ok: false, code: 'RESTRICTED', message: 'Restricted sample blocked. Nothing was imported.' });
});

it('scopes a grant to its window, file identity, lifetime and latest selection', () => {
  const root = fixture();
  let clock = 0;
  const window = new SampleAccess(root, () => clock);
  const other = new SampleAccess(root, () => clock);
  function issue() {
    const grant = window.request('public');
    if (!grant.ok) throw new Error('Public grant missing.');
    return grant.data.handle;
  }
  const first = issue();
  expect(other.inspect(first).ok).toBe(false);
  const second = issue();
  expect(window.inspect(first).ok).toBe(false);
  clock += 30_000;
  expect(window.inspect(second).ok).toBe(false);
  const third = issue();
  renameSync(join(root, 'public.txt'), join(root, 'original.txt'));
  writeFileSync(join(root, 'public.txt'), 'Alternative test data');
  expect(window.inspect(third).ok).toBe(false);
  const fourth = issue();
  window.revoke();
  expect(window.inspect(fourth).ok).toBe(false);
});

it('rejects a linked directory, a multiply-linked file and an oversized sample', () => {
  const root = fixture();
  const other = fixture();
  const alias = join(other, 'alias');
  symlinkSync(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  expect(new SampleAccess(alias).request('public').ok).toBe(false);
  const path = join(root, 'public.txt');
  const sibling = join(root, 'second-name.txt');
  linkSync(path, sibling);
  const samples = new SampleAccess(root);
  expect(samples.request('public').ok).toBe(false);
  rmSync(sibling);
  writeFileSync(path, Buffer.alloc(65_537));
  expect(samples.request('public').ok).toBe(false);
});

it('denies 1,000 invalid requests through the desktop policy and keeps the normal route available', () => {
  const info = { profile: 'R03 synthetic', version: '0.1.2', revision: 'a'.repeat(40) } as const;
  const samples = new SampleAccess(fixture());
  const cases: [boolean, string, string, unknown[]][] = [
    [false, entryURL, requestSampleChannel, ['public']],
    [true, 'about:blank', requestSampleChannel, ['public']],
    [true, entryURL, 'unregistered', []],
    [true, entryURL, inspectSampleChannel, ['invalid-uuid']],
    [true, entryURL, requestSampleChannel, ['../fixture']],
    [true, entryURL, requestSampleChannel, ['x'.repeat(4_096)]],
    [true, entryURL, infoChannel, ['SYNTHETIC-RESTRICTED-101']],
    [true, entryURL, requestSampleChannel, ['public', 'extra']],
  ];
  const start = performance.now();
  const durations: number[] = [];
  for (let i = 0; i < 1_000; i++) {
    const before = performance.now();
    const reply = desktopRequest(...cases[i % cases.length]!, info, samples);
    durations.push(performance.now() - before);
    expect(reply).toEqual({ ok: false, code: 'DENIED', message: 'Operation unavailable.' });
  }
  const elapsedMs = performance.now() - start;
  durations.sort((a, b) => a - b);
  console.log('R02_CONTRACT ' + JSON.stringify({ denied: durations.length, elapsedMs, p50Ms: durations[499], p95Ms: durations[949] }));
  expect(elapsedMs).toBeLessThan(5_000);
  expect(desktopRequest(true, entryURL, infoChannel, [], info, samples)).toEqual({ ok: true, data: info });
});
