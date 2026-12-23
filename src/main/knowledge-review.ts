import type Database from 'better-sqlite3';
import type { Session } from 'electron';
import { join } from 'node:path';
import { type Fragment, type VerifiedPage } from '../domain/annotations';
import { PdfFault } from '../domain/library';
import { extractPdf } from './pdf-parser';
import type { LibraryStore } from './library-store';

// Hand-authored examples for the explicit synthetic demo. The fixed locator was captured in this fixture's reader.
const sampleHash = '5095bf6d69d09e560fcb810c42dcb1599a48e901f722f6c83ef4bea9dbfa76a1';
const passage:Fragment = { pageIndex:0,pageLabel:'i',rotation:0,start:15,end:31,quote:'Same tide marker',prefix:'Wetland survey\n',
  suffix:'\nFirst line continues\nacross the',rects:[{x:.05098054846938776,y:.10723876953125,width:.32208158531967473,height:.033203125}] };
const fixtureId = (suffix: number) => 'd4197da5-34aa-43fe-a561-'+String(suffix).padStart(12,'0');

export async function seedKnowledgeReview(db:Database.Database,library:LibraryStore,samples:string,session:Session) {
  if(db.prepare('SELECT 1 FROM knowledge_nodes WHERE source_id IS NULL LIMIT 1').get()) return;
  // An archived study was an explicit choice. Opening the demo must respect it.
  if(db.prepare('SELECT 1 FROM source_versions v JOIN sources s ON s.id=v.source_id WHERE v.blob_hash=? AND s.archived_at IS NOT NULL').get(sampleHash)) return;
  const signal=new AbortController().signal;
  const {paper}=await library.import(join(samples,'05 Annotation study.pdf'),signal,(file,signal,tick)=>extractPdf(session,file,signal,tick),()=>{});
  if(paper.hash!==sampleHash) throw new PdfFault('SOURCE');
  const annotations=library.annotations;
  if(annotations.hasPages(paper.version)) {
    await extractPdf(session,annotations.original(paper.version),signal,()=>{},undefined,[passage]);
  } else {
    await annotations.prepare(paper.version,async file=>{
      const pages:VerifiedPage[]=[];
      await extractPdf(session,file,signal,()=>{},p=>pages.push(p),[passage]);return pages;
    });
  }
  db.transaction(()=>{
    const evidence={version:paper.version,annotation:fixtureId(1)};
    annotations.create({id:evidence.annotation,version:paper.version,hash:paper.hash,fragments:[passage],note:'',label:'Reference marker example',colour:'teal'});
    const graph=library.knowledge,topic='Wetlands';
    const marker=graph.saveConcept({id:fixtureId(2),revision:0,title:'Shared tide marker',topic,
      interpretation:'The shared marker gives the two stations a common reference for comparison.',evidence});
    const comparison=graph.saveConcept({id:fixtureId(3),revision:0,title:'Station comparison',topic,interpretation:'Compare the station observations using the same reference.',evidence:null});
    const independent=graph.saveConcept({id:fixtureId(4),revision:0,title:'Independent station markers',topic,interpretation:'Consider whether the stations use different markers.',evidence:null});
    graph.addEdge({id:fixtureId(5),from:marker,to:comparison,relation:'supports',reason:'Both station pages use the same marker label.',status:'accepted',evidence});
    graph.addEdge({id:fixtureId(6),from:marker,to:independent,relation:'contradicts',reason:'The repeated label is evidence against two separately named markers.',status:'accepted',evidence});
    graph.saveMap({id:fixtureId(7),revision:0,title:'Station field notes',topic,members:[paper.id,marker,comparison]});
    graph.saveRow({id:fixtureId(8),revision:0,source:paper.id,evidence,theme:topic,method:'Compare the marker noted on each station page.',
      assumptions:'The label refers to the same physical marker.',findings:'Both pages read “Same tide marker”.',limitations:'Two station pages. No marker coordinates are supplied.',relevance:'Establishes which comparison needs field confirmation.'});
  }).immediate();
}
