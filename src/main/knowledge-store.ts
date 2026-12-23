import Database from 'better-sqlite3';
import { conceptInput, edgeInput, mapInput, rowInput, knowledgeLimits, KnowledgeFault,
  type ConceptInput, type EdgeInput, type EvidenceRef, type MapInput, type RowInput, type Status } from '../domain/knowledge';
import { KnowledgeQueries } from '../infra/sqlite/knowledge-queries';
import type { AnnotationStore } from './annotation-store';

const tables = { concept: 'knowledge_nodes', edge: 'knowledge_edges', map: 'knowledge_maps', matrix: 'knowledge_matrix' } as const;
type Kind = keyof typeof tables;
export class KnowledgeStore extends KnowledgeQueries {
  constructor(db: Database.Database, private readonly annotations: AnnotationStore, private readonly now: () => string) { super(db); }
  private active(id: string) {
    const record = this.node(id);
    if (record.archived !== null) throw new KnowledgeFault('MISSING');
    return record;
  }
  private capture(ref: EvidenceRef | null, source?: string) {
    if (!ref) return null;
    const paper = this.db.prepare('SELECT source_id FROM source_versions WHERE id=?').pluck().get(ref.version);
    if (!paper || (source && paper !== source)) throw new KnowledgeFault('EVIDENCE');
    try {
      const annotation = this.annotations.resolve(ref.version, ref.annotation);
      if (annotation.status !== 'resolved') throw new KnowledgeFault('EVIDENCE');
      const fragments = JSON.stringify(annotation.fragments);
      this.db.prepare('INSERT INTO knowledge_evidence(id,live_id,version_id,hash,fragments_json) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .run(ref.annotation,ref.annotation,ref.version,annotation.hash,fragments);
      if (!this.db.prepare('SELECT 1 FROM knowledge_evidence WHERE id=? AND live_id=id AND version_id=? AND hash=? AND fragments_json=?')
        .get(ref.annotation,ref.version,annotation.hash,fragments)) throw new KnowledgeFault('EVIDENCE');
      return ref.annotation;
    } catch { throw new KnowledgeFault('EVIDENCE'); }
  }
  private write(kind: Kind, id: string, revision: number, value: object, change: () => void) {
    const json = JSON.stringify(value);
    return this.db.transaction(() => {
      const previous = this.db.prepare('SELECT revision,value_json FROM knowledge_revisions WHERE kind=? AND id=? ORDER BY revision DESC LIMIT 1')
        .get(kind,id) as { revision: number; value_json: string } | undefined;
      if (previous?.revision === revision + 1 && previous.value_json === json) return id;
      if ((previous?.revision ?? 0) !== revision) throw new KnowledgeFault('STALE');
      if (!previous) {
        const limit = kind === 'edge' ? knowledgeLimits.edges : kind === 'concept' ? knowledgeLimits.nodes : knowledgeLimits.collections;
        if (Number(this.db.prepare('SELECT count(*) FROM '+tables[kind]).pluck().get()) >= limit) throw new KnowledgeFault('LIMIT');
      }
      change();
      this.db.prepare('INSERT INTO knowledge_revisions VALUES(?,?,?,?,?)').run(kind,id,revision+1,json,this.now());
      return id;
    }).immediate();
  }
  saveConcept(input: ConceptInput) {
    const value = conceptInput.parse(input), { id, revision, title, topic, interpretation, evidence } = value;
    return this.write('concept',id,revision,value,() => {
      if (!revision) {
        const anchor = this.capture(evidence);
        this.db.prepare('INSERT INTO knowledge_nodes(id,title,topic,interpretation,evidence_id,created_at) VALUES(?,?,?,?,?,?)')
          .run(id,title,topic,interpretation,anchor,this.now());
      } else {
        const previous = this.active(id);
        if (previous.kind !== 'concept' || previous.evidence_id !== (evidence?.annotation ?? null) ||
          (evidence && this.evidence(previous.evidence_id)?.version !== evidence.version)) throw new KnowledgeFault('EVIDENCE');
        this.db.prepare('UPDATE knowledge_nodes SET title=?,topic=?,interpretation=?,revision=revision+1 WHERE id=?').run(title,topic,interpretation,id);
      }
    });
  }
  archiveConcept(id: string, revision: number) {
    return this.write('concept',id,revision,{ archived: true },() => {
      if (this.active(id).kind !== 'concept') throw new KnowledgeFault('MISSING');
      this.db.prepare('UPDATE knowledge_nodes SET archived_at=?,revision=revision+1 WHERE id=?').run(this.now(),id);
    });
  }
  addEdge(input: EdgeInput) {
    const edge = edgeInput.parse(input);
    return this.write('edge',edge.id,0,edge,() => {
      this.active(edge.from); this.active(edge.to);
      if (this.db.prepare('SELECT 1 FROM knowledge_edges WHERE from_id=? AND to_id=? AND relation=?').get(edge.from,edge.to,edge.relation))
        throw new KnowledgeFault('DUPLICATE');
      this.db.prepare('INSERT INTO knowledge_edges(id,from_id,to_id,relation,reason,evidence_id,status,created_at,revision) VALUES(?,?,?,?,?,?,?,?,1)')
        .run(edge.id,edge.from,edge.to,edge.relation,edge.reason,this.capture(edge.evidence),edge.status,this.now());
    });
  }
  reviewEdge(id: string, revision: number, status: Status) {
    return this.write('edge',id,revision,{ status },() => {
      const edge = this.db.prepare('SELECT from_id,to_id FROM knowledge_edges WHERE id=?').get(id) as { from_id: string; to_id: string } | undefined;
      if (!edge) throw new KnowledgeFault('MISSING');
      if (status === 'accepted') { this.active(edge.from_id); this.active(edge.to_id); }
      this.db.prepare('UPDATE knowledge_edges SET status=?,revision=revision+1 WHERE id=?').run(status,id);
    });
  }
  saveMap(input: MapInput) {
    const value = mapInput.parse(input), { id, revision, title, topic, members } = value;
    return this.write('map',id,revision,value,() => {
      const old = this.db.prepare('SELECT node_id FROM knowledge_members WHERE map_id=?').pluck().all(id);
      for (const node of members) if (!old.includes(node)) this.active(node);
      this.db.prepare(`INSERT INTO knowledge_maps VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET
        title=excluded.title,topic=excluded.topic,revision=knowledge_maps.revision+1`).run(id,title,topic);
      this.db.prepare('DELETE FROM knowledge_members WHERE map_id=?').run(id);
      const insert = this.db.prepare('INSERT INTO knowledge_members VALUES(?,?,?)');
      members.forEach((node,index) => insert.run(id,node,index));
    });
  }
  saveRow(input: RowInput) {
    const value = rowInput.parse(input), { id, revision, source, evidence, theme, method, assumptions, findings, limitations, relevance } = value;
    return this.write('matrix',id,revision,value,() => {
      const previous = this.db.prepare('SELECT source_id,evidence_id FROM knowledge_matrix WHERE id=?').get(id) as { source_id: string; evidence_id: string | null } | undefined;
      if (previous?.source_id !== source && this.active(source).kind !== 'paper') throw new KnowledgeFault('MISSING');
      const old = this.evidence(previous?.evidence_id ?? null);
      const anchor = old && old.source === source && old.annotation === evidence?.annotation && old.version === evidence.version ? old.annotation : this.capture(evidence,source);
      this.db.prepare(`INSERT INTO knowledge_matrix VALUES(?,?,?,?,?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET
        source_id=excluded.source_id,evidence_id=excluded.evidence_id,theme=excluded.theme,method=excluded.method,assumptions=excluded.assumptions,
        findings=excluded.findings,limitations=excluded.limitations,relevance=excluded.relevance,revision=knowledge_matrix.revision+1`)
        .run(id,source,anchor,theme,method,assumptions,findings,limitations,relevance);
    });
  }
}
