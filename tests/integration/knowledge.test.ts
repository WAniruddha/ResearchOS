import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { LibraryStore } from '../../src/main/library-store';
import { createDesktopProfile } from '../../src/main/profile';

it('persists directed neighbourhoods, separates proposals and rolls back invalid or duplicate links', () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), pages = new PageStore(':memory:');
  try {
    const graph = new LibraryStore(pages.db, run.directory).knowledge;
    const concept = (title: string) => graph.saveConcept({ id: randomUUID(), revision: 0, title, topic: 'Tides', interpretation: '', evidence: null });
    const a = concept('Field marker'), b = concept('Tide height'), c = concept('Second reading');
    const edge = { id: randomUUID(), from: a, to: b, relation: 'supports' as const, reason: 'Shared reference point', evidence: null, status: 'accepted' as const };
    graph.addEdge(edge);
    expect(() => graph.addEdge({ ...edge, id: randomUUID() })).toThrow(/already exists/);
    expect(() => graph.addEdge({ ...edge, id: randomUUID(), to: randomUUID() })).toThrow();
    const second = graph.addEdge({ ...edge, id: randomUUID(), from: c, to: a, status: 'proposed' });
    const filter = { kind: 'all' as const, topic: '', offset: 0 };
    expect(graph.graph({ ...filter, id: a, status: 'accepted' }).edges.map(e => e.id)).toEqual([edge.id]);
    expect(graph.graph({ ...filter, id: a, status: 'proposed' }).edges[0]).toMatchObject({ from: c, to: a, origin: 'human' });
    graph.reviewEdge(second, 1, 'rejected');
    expect(graph.graph({ ...filter, id: a, status: 'proposed' }).edges).toEqual([]);
    expect(graph.graph({ ...filter, id: a, status: 'rejected' }).edges).toHaveLength(1);
    expect(() => graph.reviewEdge(second, 1, 'accepted')).toThrow();
    expect(pages.db.prepare('SELECT count(*) FROM knowledge_edges').pluck().get()).toBe(2);
  } finally { pages.close(); run.remove(); }
});

it('migrates an annotated R06 paper, preserves immutable citations and restores independent graph and matrix revisions', async () => {
  const { default: Database } = await import('better-sqlite3');
  const { unlinkSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { privateDirectory } = await import('../../src/main/storage-paths');
  const { WorkspaceService } = await import('../../src/main/workspace-service');
  const { verifySnapshot } = await import('../../src/main/snapshots');
  const { verifyKnowledgeSnapshot } = await import('../../src/infra/sqlite/knowledge-snapshot');
  const { migrate } = await import('../../src/infra/sqlite/migrations');
  const { syntheticPdf } = await import('../../src/main/pdf-review');
  const { entryURL } = await import('../../src/main/policy');
  const { textAnchor } = await import('../../src/domain/annotations');
  const run = createDesktopProfile(undefined,[process.cwd()]), root = privateDirectory(join(run.directory,'workspace'),true);
  try {
    const empty=await WorkspaceService.open(root);await empty.close();
    const primary=join(root,'profiles','primary'), file=join(primary,'workspace.sqlite'), annotation=randomUUID();
    unlinkSync(file);
    const old=new Database(file), text='Station two at high tide', original=join(run.samples,'Marsh.pdf');
    const paper=await (async()=>{
      try {
        migrate(old,7);const store=new LibraryStore(old,primary);
        writeFileSync(original,syntheticPdf([text]));
        const {paper}=await store.import(original,new AbortController().signal,async()=>[text],()=>{});
        await store.annotations.prepare(paper.version,async()=>[{text,label:'i',rotation:0}]);
        store.annotations.create({id:annotation,version:paper.version,hash:paper.hash,label:'Tide',note:'My note',colour:'teal',
          fragments:[{pageIndex:0,pageLabel:'i',rotation:0,...textAnchor(text,0,11),rects:[{x:.1,y:.1,width:.2,height:.04}]}]});
        return paper;
      } finally {old.close();}
    })();
    const service=await WorkspaceService.open(root);
    try {
      const state=await service.handle(true,entryURL,'listTree',[]);if(!state.ok) throw Error(state.code);
      const rollback=state.data.backups[0]!.id;
      expect(verifySnapshot(join(root,'snapshots',rollback),rollback).schema).toBe(7);
      const library=service.libraryStore('primary'), graph=library.knowledge, evidence={version:paper.version,annotation};
      const concept={id:randomUUID(),revision:0,title:'Station comparison',topic:'Tides',interpretation:'Same marker',evidence};
      graph.saveConcept(concept);expect(graph.saveConcept(concept)).toBe(concept.id);
      const edge={id:randomUUID(),from:concept.id,to:paper.id,relation:'supports' as const,reason:'Shared marker',status:'accepted' as const,evidence};
      graph.addEdge(edge);
      const map={id:randomUUID(),revision:0,title:'Field methods',topic:'Tides',members:[concept.id,paper.id]};
      graph.saveMap(map);
      expect(()=>graph.saveMap({...map,revision:1,members:[paper.id,randomUUID()]})).toThrow();
      const row={id:randomUUID(),revision:0,source:paper.id,evidence,theme:'Tides',method:'Field log',assumptions:'One datum',findings:'Paired marks',limitations:'Two stations',relevance:'Compare sites'};
      graph.saveRow(row);
      expect(()=>graph.saveRow({...row,id:randomUUID(),source:concept.id})).toThrow();
      const otherPath=join(run.samples,'Second paper.pdf');
      writeFileSync(otherPath,syntheticPdf(['Another station']));
      const other=await library.import(otherPath,new AbortController().signal,async()=>['Another station'],()=>{});
      expect(()=>graph.saveRow({...row,id:randomUUID(),source:other.paper.id})).toThrow(/highlight/);
      library.archive(other.paper.id,1);
      const q={id:concept.id,kind:'all' as const,topic:'',status:'accepted' as const,offset:0};
      expect(graph.graph(q)).toMatchObject({node:{evidence:{...evidence,quote:'Station two',state:'available'}},edges:[{to:paper.id}]});
      expect(graph.backlinks(paper.version,annotation,0).items.map(n=>n.id)).toEqual([concept.id]);
      expect(graph.maps({topic:'tide',offset:0}).items[0]!.members.map(n=>n.id)).toEqual(map.members);
      const saved=await service.handle(true,entryURL,'createBackup',['primary']);if(!saved.ok)throw Error(saved.code);
      const backup=saved.data.backups.find(b=>b.id!==rollback)!.id;
      library.annotations.remove(paper.version,annotation,1);
      expect(graph.graph(q).node.evidence).toMatchObject({annotation,version:paper.version,state:'highlight-deleted',quote:'Station two'});
      graph.saveConcept({...concept,revision:1,interpretation:'My edited reading'});
      expect(()=>graph.saveConcept({...concept,revision:2,evidence:null})).toThrow();
      graph.saveRow({...row,revision:1,findings:'Updated'});
      library.archive(paper.id,1);
      graph.archiveConcept(concept.id,2);
      expect(graph.graph(q)).toMatchObject({node:{archived:true,evidence:{state:'paper-archived'}},edges:[{other:{archived:true}}]});
      expect(graph.matrix({topic:'Tides',offset:0}).items[0]).toMatchObject({findings:'Updated',paper:{archived:true},evidence:{state:'paper-archived'}});
      expect(graph.nodes({kind:'all',topic:'',offset:0,search:''}).total).toBe(0);
      const restored=await service.handle(true,entryURL,'restoreBackup',['primary',backup]);if(!restored.ok)throw Error(restored.code);
      const copy=service.libraryStore(restored.data.profile);
      expect(copy.knowledge.graph(q).node.evidence?.state).toBe('available');
      expect(copy.annotations.resolve(paper.version,annotation)).toMatchObject({note:'My note',status:'resolved'});
      expect(copy.knowledge.matrix({topic:'Tides',offset:0}).items[0]?.findings).toBe('Paired marks');
      const db=new Database(file);
      try {
        verifyKnowledgeSnapshot(db);
        db.prepare("UPDATE knowledge_matrix SET findings='Different text' WHERE id=?").run(row.id);
        expect(()=>verifyKnowledgeSnapshot(db)).toThrow();
      } finally {db.close();}
    } finally {await service.close();}
  } finally {run.remove();}
},30000);
