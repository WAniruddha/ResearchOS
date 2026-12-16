import type Database from 'better-sqlite3';
import { annotationSchema, savedFragment } from '../../contracts/annotations';
import { annotationLimits, extractionVersion, matchesAnchor, orderedFragments, verifiedPage, type Fragment } from '../../domain/annotations';
import { PdfFault, pdfLimits } from '../../domain/library';

export function fragmentsMatch(db: Database.Database, version: string, fragments: readonly Fragment[]) {
  const get = db.prepare('SELECT text,label,rotation,extraction FROM annotation_pages WHERE version_id=? AND page_index=?');
  return fragments.every(f => {
    const page = get.get(version, f.pageIndex) as { text: string; label: string; rotation: number; extraction: string } | undefined;
    return page?.extraction === extractionVersion && f.pageLabel === page.label && f.rotation === page.rotation && matchesAnchor(page.text, f);
  });
}

export function readAnnotation(db: Database.Database, version: string, id: string) {
  const row = db.prepare(`SELECT a.id,a.version_id AS version,a.source_hash AS hash,a.extraction,a.created_at AS createdAt,
    n.body AS note,n.label,n.colour,n.revision FROM annotations a JOIN annotation_notes n ON n.annotation_id=a.id
    WHERE a.version_id=? AND a.id=?`).get(version, id) as object | undefined;
  if (!row) throw new PdfFault('STALE');
  const fragments = db.prepare(`SELECT id,page_index AS pageIndex,page_label AS pageLabel,rotation,start_offset AS start,end_offset AS end,
    quote,prefix,suffix,rects_json AS rects FROM annotation_fragments WHERE annotation_id=? ORDER BY position LIMIT ?`)
    .all(id, annotationLimits.fragments + 1).map(value => {
      const fragment = value as { rects: string };
      return savedFragment.parse({ ...fragment, rects: JSON.parse(fragment.rects) });
    });
  return annotationSchema.parse({ ...row, fragments, status: 'unresolved' });
}

export function verifyAnnotationSnapshot(db: Database.Database, schema: number) {
  if (schema >= 7 && db.prepare(`SELECT 1 FROM annotations a LEFT JOIN annotation_order m ON m.annotation_id=a.id
    WHERE m.annotation_id IS NULL LIMIT 1`).get()) throw new PdfFault('ANCHOR');
  const count = db.prepare('SELECT count(*) FROM annotation_fragments').pluck().get() as number;
  if (count > annotationLimits.profileFragments) throw new PdfFault('LIMIT');
  const caches = db.prepare(`SELECT version_id FROM annotation_pages GROUP BY version_id HAVING count(*) <>
    (SELECT page_count FROM source_versions WHERE id=version_id) OR sum(length(text))>?`).get(pdfLimits.text);
  if (caches) throw new PdfFault('ANCHOR');
  for (const value of db.prepare('SELECT text,label,rotation,extraction FROM annotation_pages').iterate()) {
    const { extraction, ...page } = value as { text: string; label: string; rotation: number; extraction: string };
    if (extraction !== extractionVersion || !verifiedPage.safeParse(page).success) throw new PdfFault('ANCHOR');
  }
  for (const value of db.prepare(`SELECT a.*,v.blob_hash FROM annotations a JOIN source_versions v ON v.id=a.version_id`).iterate()) {
    const row = value as { id: string; version_id: string; source_hash: string; blob_hash: string; first_page: number; first_offset: number; first_y: number; first_x: number };
    const record = readAnnotation(db, row.version_id, row.id);
    const ordered = orderedFragments(record.fragments), first = ordered[0]!;
    if (row.source_hash !== row.blob_hash || record.extraction !== extractionVersion ||
      ordered.some((f, i) => f !== record.fragments[i]) || first.pageIndex !== row.first_page || first.start !== row.first_offset ||
      first.rects[0]!.x !== row.first_x || first.rects[0]!.y !== row.first_y || !fragmentsMatch(db, row.version_id, record.fragments)) throw new PdfFault('ANCHOR');
  }
}
