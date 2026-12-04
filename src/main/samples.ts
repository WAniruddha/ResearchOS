import { randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, writeFileSync, type BigIntStats } from 'node:fs';
import { join } from 'node:path';
import { denied, restricted, type GrantReply, type InspectionReply, type SampleName } from '../contracts/desktop';
import { checkedDirectory } from './profile';

const fixtures = {
  public: { classification: 'PUBLIC', identifier: 'public.txt' },
  restricted: { classification: 'RESTRICTED', identifier: 'SYNTHETIC-RESTRICTED-101' },
} as const;
const maxBytes = 65_536;
const lifetimeMs = 30_000;

export function seedPublicSample(directory: string) {
  writeFileSync(join(checkedDirectory(directory), fixtures.public.identifier), 'Quartz reference sample.\n', { flag: 'wx', mode: 0o600 });
}

function eligible(file: BigIntStats) {
  return file.isFile() && file.nlink === 1n && file.size <= maxBytes;
}

function sameFile(a: BigIntStats, b: BigIntStats) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.ctimeNs === b.ctimeNs;
}

// One window owns one outstanding grant. Only the built-in public sample has a file.
export class SampleAccess {
  private grant?: { id: string; expires: number; file: BigIntStats };

  constructor(private directory: string, private now = () => performance.now()) {}

  revoke() { delete this.grant; }

  request(name: SampleName): GrantReply {
    this.revoke();
    const fixture = fixtures[name];
    if (!fixture) return denied;
    if (fixture.classification === 'RESTRICTED') return restricted;
    try {
      const file = lstatSync(join(checkedDirectory(this.directory), fixture.identifier), { bigint: true });
      if (!eligible(file)) return denied;
      const id = randomUUID();
      this.grant = { id, expires: this.now() + lifetimeMs, file };
      return { ok: true, data: { handle: id } };
    } catch { return denied; }
  }

  inspect(handle: string): InspectionReply {
    const grant = this.grant;
    if (!grant || grant.id !== handle) return denied;
    this.revoke();
    if (this.now() >= grant.expires) return denied;
    try {
      const path = join(checkedDirectory(this.directory), fixtures.public.identifier);
      const entry = lstatSync(path, { bigint: true });
      if (!eligible(entry) || !sameFile(grant.file, entry)) return denied;
      const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      try {
        const opened = fstatSync(fd, { bigint: true });
        if (!eligible(opened) || !sameFile(entry, opened)) return denied;
        const bytes = Number(opened.size);
        const buffer = Buffer.alloc(bytes + 1);
        if (readSync(fd, buffer, 0, buffer.length, 0) !== bytes || !sameFile(opened, fstatSync(fd, { bigint: true }))) return denied;
        return { ok: true, data: { bytes } };
      } finally { closeSync(fd); }
    } catch { return denied; }
  }
}
