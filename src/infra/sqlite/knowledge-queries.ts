import type Database from 'better-sqlite3';
import { evidenceInfo, mapRecord, matrixRecord, type EvidenceInfo, type GraphResult, type NodeSummary } from '../../contracts/knowledge';
import { knowledgeLimits, KnowledgeFault, type Filter, type Status } from '../../domain/knowledge';

type NodeRow = Omit<NodeSummary, 'archived'> & { archived: string | null; interpretation: string; revision: number; version: string | null; evidence_id: string | null };
const summary = (row: NodeRow): NodeSummary => ({ id: row.id, kind: row.kind, title: row.title, topic: row.topic, archived: row.archived !== null });
const filterNodes = "(@kind='all' OR n.kind=@kind) AND (@topic='' OR instr(lower(n.topic),lower(@topic))>0)";
type Paging = { topic: string; offset: number };
export class KnowledgeQueries {
  constructor(protected readonly db: Database.Database) {}
  protected node(id: string) {
    const row = this.db.prepare('SELECT * FROM knowledge_index WHERE id=?').get(id) as NodeRow | undefined;
    if (!row) throw new KnowledgeFault('MISSING');
    return row;
  }
  protected evidence(id: string | null): EvidenceInfo | null {
    if (!id) return null;
    const row = this.db.prepare(`SELECT e.id AS annotation,e.version_id AS version,s.id AS source,s.title,
      substr(json_extract(e.fragments_json,'$[0].quote'),1,200) AS quote,json_extract(e.fragments_json,'$[0].pageIndex')+1 AS page,
      json_extract(e.fragments_json,'$[0].pageLabel') AS pageLabel,CASE WHEN s.archived_at IS NOT NULL THEN 'paper-archived'
      WHEN e.live_id IS NULL THEN 'highlight-deleted' ELSE 'available' END AS state
      FROM knowledge_evidence e JOIN source_versions v ON v.id=e.version_id JOIN sources s ON s.id=v.source_id WHERE e.id=?`).get(id);
    return evidenceInfo.parse(row);
  }
  protected page<T>(from: string, order: string, params: Record<string, string | number>, offset: number, read: (id: string) => T, size: number = knowledgeLimits.page) {
    const total = this.db.prepare('SELECT count(*) ' + from).pluck().get(params) as number;
    const ids = this.db.prepare('SELECT n.id ' + from + ' ORDER BY ' + order + ' LIMIT @size OFFSET @offset').pluck().all({ ...params, size, offset }) as string[];
    return { total, items: ids.map(read) };
  }
  nodes(input: Filter & { search: string }) {
    const { kind, topic, search, offset } = input;
    return this.page('FROM knowledge_index n WHERE n.archived IS NULL AND ' + filterNodes + ' AND instr(lower(n.title),lower(@search))>0',
      "n.kind='paper',n.evidence_id IS NULL,n.title COLLATE NOCASE,n.id", { kind, topic, search }, offset, id => summary(this.node(id)));
  }
  backlinks(version: string, annotation: string | undefined, offset: number) {
    if (!annotation) return this.citations('e.version_id=@version', { version }, offset);
    return this.citations('e.version_id=@version AND e.id=@annotation', { version, annotation }, offset);
  }
  private citations(condition: string, params: Record<string, string>, offset: number) {
    return this.page('FROM knowledge_nodes n JOIN knowledge_evidence e ON e.id=n.evidence_id WHERE ' + condition,
      'n.title COLLATE NOCASE,n.id', params, offset, id => summary(this.node(id)));
  }
  graph(input: Filter & { id: string; status: Status }): GraphResult {
    const { id, kind, topic, offset, status } = input, current = this.node(id);
    const join = `FROM knowledge_edges e JOIN knowledge_index n ON n.id=CASE WHEN e.from_id=@id THEN e.to_id ELSE e.from_id END
      WHERE (e.from_id=@id OR e.to_id=@id) AND e.status=@status AND ` + filterNodes;
    const params = { id, kind, topic, status };
    const total = this.db.prepare('SELECT count(*) ' + join).pluck().get(params) as number;
    const rows = this.db.prepare(`SELECT e.id,e.from_id AS "from",e.to_id AS "to",e.relation,e.reason,e.status,e.origin,e.revision,
      e.evidence_id,n.id AS other ` + join + ' ORDER BY n.title COLLATE NOCASE,e.relation,e.id LIMIT @size OFFSET @offset')
      .all({ ...params, size: knowledgeLimits.graphPage, offset }) as (Omit<GraphResult['edges'][number], 'other' | 'evidence'> & { other: string; evidence_id: string | null })[];
    return { node: { ...summary(current), interpretation: current.interpretation, version: current.version, revision: current.revision, evidence: this.evidence(current.evidence_id) },
      total, edges: rows.map(({ other, evidence_id, ...edge }) => ({ ...edge, other: summary(this.node(other)), evidence: this.evidence(evidence_id) })),
      citations: current.version ? this.citations('e.version_id=@version', { version: current.version }, 0) : { items: [], total: 0 } };
  }
  maps({ topic, offset }: Paging) {
    return this.page('FROM knowledge_maps n WHERE instr(lower(n.topic),lower(@topic))>0','n.title COLLATE NOCASE,n.id',{ topic },offset,id => {
      const row = this.db.prepare('SELECT id,title,topic,revision FROM knowledge_maps WHERE id=?').get(id) as object;
      const members = this.db.prepare('SELECT node_id FROM knowledge_members WHERE map_id=? ORDER BY position').pluck().all(id) as string[];
      return mapRecord.parse({ ...row, members: members.map(key => summary(this.node(key))) });
    });
  }
  matrix({ topic, offset }: Paging) {
    return this.page('FROM knowledge_matrix n WHERE instr(lower(n.theme),lower(@topic))>0','n.theme COLLATE NOCASE,n.id',{ topic },offset,id => {
      const row = this.db.prepare('SELECT * FROM knowledge_matrix WHERE id=?').get(id) as { source_id: string; evidence_id: string | null };
      const { source_id, evidence_id, ...fields } = row;
      return matrixRecord.parse({ ...fields, source: source_id, paper: summary(this.node(source_id)), evidence: this.evidence(evidence_id) });
    });
  }
}
