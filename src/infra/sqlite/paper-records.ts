import { paper, type Paper } from '../../contracts/library';

export const selectPaper = `SELECT s.id,s.title,s.authors_json,s.year,s.doi,s.reading,s.verification,s.revision,
  v.id AS version,v.blob_hash AS hash,b.size AS bytes,v.page_count AS pages FROM sources s
  JOIN source_versions v ON v.source_id=s.id JOIN blobs b ON b.hash=v.blob_hash`;
export function unpack(row: unknown): Paper {
  const { authors_json, ...data } = row as { authors_json: string };
  return paper.parse({ ...data, authors: JSON.parse(authors_json) });
}
