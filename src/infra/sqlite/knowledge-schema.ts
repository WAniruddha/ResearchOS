export const knowledgeSchema = `
CREATE TABLE knowledge_evidence (
  id TEXT PRIMARY KEY NOT NULL, live_id TEXT UNIQUE REFERENCES annotations(id) ON DELETE SET NULL,
  version_id TEXT NOT NULL REFERENCES source_versions(id), hash TEXT NOT NULL, fragments_json TEXT NOT NULL,
  CHECK(live_id IS NULL OR live_id=id)
) STRICT;
CREATE INDEX knowledge_evidence_version ON knowledge_evidence(version_id);
CREATE TRIGGER knowledge_evidence_fixed BEFORE UPDATE OF id,version_id,hash,fragments_json ON knowledge_evidence
  BEGIN SELECT RAISE(ABORT,'immutable knowledge evidence'); END;
CREATE TABLE knowledge_nodes (
  id TEXT PRIMARY KEY NOT NULL, source_id TEXT UNIQUE REFERENCES sources(id), title TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '', interpretation TEXT NOT NULL DEFAULT '', evidence_id TEXT REFERENCES knowledge_evidence(id),
  origin TEXT NOT NULL DEFAULT 'human' CHECK(origin='human'), verification TEXT NOT NULL DEFAULT 'unverified' CHECK(verification='unverified'),
  ai_eligible INTEGER NOT NULL DEFAULT 0 CHECK(ai_eligible=0), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
  created_at TEXT NOT NULL, archived_at TEXT,
  CHECK((source_id IS NULL AND length(trim(title))>0) OR (source_id IS NOT NULL AND source_id=id AND title='' AND evidence_id IS NULL))
) STRICT;
CREATE INDEX knowledge_concept_evidence ON knowledge_nodes(evidence_id);
INSERT INTO knowledge_nodes(id,source_id,created_at) SELECT source_id,source_id,imported_at FROM source_versions;
CREATE TRIGGER knowledge_paper AFTER INSERT ON source_versions BEGIN
  INSERT INTO knowledge_nodes(id,source_id,created_at) VALUES(new.source_id,new.source_id,new.imported_at);
END;
CREATE VIEW knowledge_index AS SELECT n.id,CASE WHEN s.id IS NULL THEN 'concept' ELSE 'paper' END AS kind,
  coalesce(s.title,n.title) AS title,n.topic,coalesce(s.archived_at,n.archived_at) AS archived,n.revision,n.interpretation,n.evidence_id,
  v.id AS version FROM knowledge_nodes n LEFT JOIN sources s ON s.id=n.source_id LEFT JOIN source_versions v ON v.source_id=s.id;
CREATE TABLE knowledge_edges (
  id TEXT PRIMARY KEY NOT NULL, from_id TEXT NOT NULL REFERENCES knowledge_nodes(id), to_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  relation TEXT NOT NULL CHECK(relation IN ('supports','contradicts','implements','validates','extends','raises-question','relates-to')), reason TEXT NOT NULL CHECK(length(trim(reason))>0),
  evidence_id TEXT REFERENCES knowledge_evidence(id), status TEXT NOT NULL CHECK(status IN ('accepted','proposed','rejected')),
  origin TEXT NOT NULL DEFAULT 'human' CHECK(origin='human'), created_at TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1),
  CHECK(from_id<>to_id), UNIQUE(from_id,to_id,relation)
) STRICT;
CREATE INDEX knowledge_out ON knowledge_edges(from_id,status,id);
CREATE INDEX knowledge_in ON knowledge_edges(to_id,status,id);
CREATE INDEX knowledge_edge_evidence ON knowledge_edges(evidence_id);
CREATE TABLE knowledge_maps(id TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL,topic TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1)) STRICT;
CREATE TABLE knowledge_members(map_id TEXT NOT NULL REFERENCES knowledge_maps(id), node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  position INTEGER NOT NULL CHECK(position>=0), PRIMARY KEY(map_id,node_id), UNIQUE(map_id,position)) STRICT;
CREATE INDEX knowledge_members_node ON knowledge_members(node_id);
CREATE TABLE knowledge_matrix(id TEXT PRIMARY KEY NOT NULL,source_id TEXT NOT NULL REFERENCES sources(id),evidence_id TEXT REFERENCES knowledge_evidence(id),
  theme TEXT NOT NULL,method TEXT NOT NULL,assumptions TEXT NOT NULL,findings TEXT NOT NULL,limitations TEXT NOT NULL,relevance TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=1)) STRICT;
CREATE INDEX knowledge_matrix_source ON knowledge_matrix(source_id);
CREATE TABLE knowledge_revisions(kind TEXT NOT NULL CHECK(kind IN ('concept','edge','map','matrix')),id TEXT NOT NULL,revision INTEGER NOT NULL,
  value_json TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(kind,id,revision)) STRICT;`;
