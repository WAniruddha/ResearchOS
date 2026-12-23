import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { savedFragment } from '../../contracts/annotations';
import { annotationLimits, orderedFragments } from '../../domain/annotations';
import { conceptInput, edgeInput, edgeStatus, mapInput, rowInput, knowledgeLimits } from '../../domain/knowledge';
import { WorkspaceFault } from '../../domain/pages';
import { fragmentsMatch, readAnnotation } from './annotation-records';

const archived = z.strictObject({ archived: z.literal(true) });
const reviewed = z.strictObject({ status: edgeStatus });
export function verifyKnowledgeSnapshot(db: Database.Database) {
  const invalid = () => { throw new WorkspaceFault('CORRUPT'); };
  if (db.prepare('SELECT 1 FROM source_versions v LEFT JOIN knowledge_nodes n ON n.source_id=v.source_id WHERE n.id IS NULL LIMIT 1').get() ||
    db.prepare(`SELECT 1 FROM knowledge_revisions r LEFT JOIN (
      SELECT 'concept' kind,id,revision FROM knowledge_nodes WHERE source_id IS NULL UNION ALL
      SELECT 'edge',id,revision FROM knowledge_edges UNION ALL SELECT 'map',id,revision FROM knowledge_maps UNION ALL
      SELECT 'matrix',id,revision FROM knowledge_matrix) n ON n.kind=r.kind AND n.id=r.id WHERE n.id IS NULL OR r.revision<1 OR r.revision>n.revision LIMIT 1`).get()) invalid();
  for (const row of db.prepare(`SELECT e.*,v.blob_hash FROM knowledge_evidence e JOIN source_versions v ON v.id=e.version_id`).iterate() as Iterable<{
    id:string;live_id:string|null;version_id:string;hash:string;blob_hash:string;fragments_json:string }>) {
    if (!z.uuidv4().safeParse(row.id).success || row.hash!==row.blob_hash) invalid();
    const fragments=z.array(savedFragment).min(1).max(annotationLimits.fragments).parse(JSON.parse(row.fragments_json));
    if (!isDeepStrictEqual(orderedFragments(fragments),fragments) || !fragmentsMatch(db,row.version_id,fragments)) invalid();
    if (row.live_id && !isDeepStrictEqual(readAnnotation(db,row.version_id,row.id).fragments,fragments)) invalid();
  }
  const history=db.prepare('SELECT revision,value_json FROM knowledge_revisions WHERE kind=? AND id=? ORDER BY revision');
  const ref = (id:string|null) => id===null ? null : db.prepare('SELECT version_id AS version,id AS annotation FROM knowledge_evidence WHERE id=?').get(id);
  function revisions(kind:string,id:string,expected:number):unknown[] {
    const rows=history.all(kind,id) as {revision:number;value_json:string}[];
    if (rows.length!==expected || rows.some((r,i)=>r.revision!==i+1)) invalid();
    return rows.map(r=>JSON.parse(r.value_json));
  }
  const counts = [['knowledge_nodes',knowledgeLimits.nodes+500],['knowledge_edges',knowledgeLimits.edges],['knowledge_maps',knowledgeLimits.collections],['knowledge_matrix',knowledgeLimits.collections]] as const;
  for (const [table,max] of counts) if (Number(db.prepare('SELECT count(*) FROM '+table).pluck().get())>max) invalid();
  for (const n of db.prepare('SELECT id,title,topic,interpretation,revision,evidence_id,archived_at FROM knowledge_nodes WHERE source_id IS NULL').iterate() as Iterable<{
    id:string;title:string;topic:string;interpretation:string;revision:number;evidence_id:string|null;archived_at:string|null }>) {
    const h=revisions('concept',n.id,n.revision);
    if(n.archived_at) archived.parse(h.pop());
    const all=h.map((v,i)=>{const row=conceptInput.parse(v);if(row.id!==n.id || row.revision!==i || !isDeepStrictEqual(row.evidence,ref(n.evidence_id))) invalid();return row;});
    const last=all.at(-1);
    if (!last || last.title!==n.title || last.topic!==n.topic || last.interpretation!==n.interpretation) invalid();
  }
  for (const e of db.prepare('SELECT * FROM knowledge_edges').iterate() as Iterable<{id:string;revision:number;from_id:string;to_id:string;reason:string;relation:string;status:string;evidence_id:string|null}>) {
    const [first,...later]=revisions('edge',e.id,e.revision), original=edgeInput.parse(first), changes=later.map(v=>reviewed.parse(v));
    if(original.id!==e.id || original.from!==e.from_id || original.to!==e.to_id || original.relation!==e.relation || original.reason!==e.reason ||
      (changes.at(-1)?.status ?? original.status)!==e.status || !isDeepStrictEqual(original.evidence,ref(e.evidence_id))) invalid();
  }
  for (const m of db.prepare('SELECT * FROM knowledge_maps').iterate() as Iterable<{id:string;revision:number;title:string;topic:string}>) {
    const h=revisions('map',m.id,m.revision).map((v,i)=>{const row=mapInput.parse(v);if(row.id!==m.id || row.revision!==i) invalid();return row;});
    const last=h.at(-1)!, members=db.prepare('SELECT node_id FROM knowledge_members WHERE map_id=? ORDER BY position').pluck().all(m.id);
    if(m.title!==last.title || m.topic!==last.topic || !isDeepStrictEqual(members,last.members)) invalid();
  }
  for (const row of db.prepare('SELECT * FROM knowledge_matrix').iterate() as Iterable<{id:string;revision:number;source_id:string;evidence_id:string|null}>) {
    const {source_id,evidence_id,...fields}=row;
    const h=revisions('matrix',row.id,row.revision).map((v,i)=>{const entry=rowInput.parse(v);if(entry.id!==row.id || entry.revision!==i) invalid();return entry;});
    const evidence=ref(evidence_id);
    if(evidence_id && !db.prepare('SELECT 1 FROM knowledge_evidence e JOIN source_versions v ON v.id=e.version_id WHERE e.id=? AND v.source_id=?').get(evidence_id,source_id)) invalid();
    if(!isDeepStrictEqual(h.at(-1),{...fields,revision:row.revision-1,source:source_id,evidence})) invalid();
  }
}
