import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { LibraryStore } from '../../src/main/library-store';
import { createDesktopProfile } from '../../src/main/profile';

it('deduplicates original bytes, preserves edited metadata, indexes page locations and rolls back incomplete imports', async () => {
  const run = createDesktopProfile(undefined,[process.cwd()]);
  const pages = new PageStore(join(run.directory,'workspace.sqlite'));
  try {
    const store = new LibraryStore(pages.db,run.directory);
    const path = join(run.samples,'fixture.pdf');
    const original = Buffer.from('%PDF-1.7\nSynthetic parser fixture\n%%EOF\n');
    writeFileSync(path,original);
    const signal = new AbortController().signal;
    await expect(store.import(path,signal,async () => {throw Error('Interrupted parser');},() => {})).rejects.toThrow();
    expect(readdirSync(join(run.directory,'blobs'))).toEqual([]);
    const result = await store.import(path,signal,async () => ['First','Estuary census'],() => {});
    expect(result.paper.hash).toBe(createHash('sha256').update(original).digest('hex'));
    const {id,revision,version} = result.paper;
    expect(store.read(version,0)).toEqual(new Uint8Array(original));
    const updated = store.update(id,revision,{title:'Census',authors:['A. Field'],year:null,doi:null,verification:'verified',reading:'read'});
    const duplicate = await store.import(path,signal,async () => {throw Error('Duplicate parsed');},() => {});
    expect(duplicate).toEqual({paper:updated,duplicate:true});
    expect(store.search('estuary')).toEqual([{id,title:'Census',page:2}]);
    expect(readFileSync(path)).toEqual(original);
    expect(readdirSync(join(run.directory,'blobs'))).toEqual([result.paper.hash+'.pdf']);
    store.archive(id,updated.revision);
    expect(store.search('estuary')).toEqual([]);
  } finally {pages.close();run.remove();}
});

it('cleans a partial streamed copy on cancellation and rejects swapped, linked and oversized inputs', async () => {
  const run=createDesktopProfile(undefined,[process.cwd()]), pages=new PageStore(join(run.directory,'workspace.sqlite'));
  try {
    const store=new LibraryStore(pages.db,run.directory), path=join(run.samples,'bounded.pdf');
    const { openSync, closeSync, ftruncateSync, linkSync, unlinkSync }=await import('node:fs');
    const {pdfLimits}=await import('../../src/domain/library');
    writeFileSync(path,Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.alloc(pdfLimits.chunk*3)]));
    const controller=new AbortController();
    await expect(store.import(path,controller.signal,async()=>['unused'],p=>{if(p.phase==='copying' && p.done)controller.abort();})).rejects.toMatchObject({code:'CANCELLED'});
    expect(store.list()).toEqual([]);expect(readdirSync(join(run.directory,'blobs'))).toEqual([]);
    const linked=join(run.samples,'linked.pdf');linkSync(path,linked);
    await expect(store.import(linked,new AbortController().signal,async()=>['unused'],()=>{})).rejects.toMatchObject({code:'DENIED'});
    unlinkSync(linked);
    const fd=openSync(path,'r+');try {ftruncateSync(fd,pdfLimits.bytes+1);}finally{closeSync(fd);}
    await expect(store.import(path,new AbortController().signal,async()=>['unused'],()=>{})).rejects.toMatchObject({code:'LIMIT'});
    writeFileSync(path,'%PDF-synthetic\n%%EOF');
    const changed=await store.import(path,new AbortController().signal,async()=>['census'],()=>{});
    const blob=join(run.directory,'blobs',changed.paper.hash+'.pdf');
    writeFileSync(blob,'%PDF-corrupted\n%%EOF');
    expect(()=>store.read(changed.paper.version,0)).toThrow();
    expect(readFileSync(path,'utf8')).toBe('%PDF-synthetic\n%%EOF');
  } finally {pages.close();run.remove();}
});

it('restores original bytes and search independently and rejects a tampered snapshot',async()=>{
  const {WorkspaceService}=await import('../../src/main/workspace-service');
  const {privateDirectory}=await import('../../src/main/storage-paths');
  const {entryURL}=await import('../../src/main/policy');
  const run=createDesktopProfile(undefined,[process.cwd()]),root=privateDirectory(join(run.directory,'workspace'),true);
  const service=await WorkspaceService.open(root);
  try {
    const file=join(run.samples,'backup.pdf'),buffer=Buffer.from('%PDF-original synthetic bytes\n%%EOF');
    writeFileSync(file,buffer);
    const store=service.libraryStore('primary'),r=await store.import(file,new AbortController().signal,async()=>['Tideline sample'],()=>{});
    const backup=await service.handle(true,entryURL,'createBackup',['primary']);
    if(!backup.ok)throw Error(backup.code);
    const snapshot=backup.data.backups[0]!.id;
    const restored=await service.handle(true,entryURL,'restoreBackup',['primary',snapshot]);
    if(!restored.ok)throw Error(restored.code);
    const copy=service.libraryStore(restored.data.profile);
    expect(copy.search('tideline')).toHaveLength(1);
    expect(copy.read(r.paper.version,0)).toEqual(new Uint8Array(buffer));
    writeFileSync(join(root,'snapshots',snapshot,'blobs',r.paper.hash+'.pdf'),Buffer.alloc(buffer.length));
    expect(await service.handle(true,entryURL,'restoreBackup',[restored.data.profile,snapshot])).toMatchObject({code:'CORRUPT'});
    expect(copy.read(r.paper.version,0)).toEqual(new Uint8Array(buffer));
  } finally {await service.close();run.remove();}
});
