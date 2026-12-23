import { useEffect, useState } from 'react';
import type { Annotation } from '../contracts/annotations';
import type { KnowledgeAPI, NodeSummary } from '../contracts/knowledge';
import type { PaperHit } from '../contracts/library';
import type { EvidenceRef } from '../domain/knowledge';
import { knowledgeLimits } from '../domain/knowledge';

export type PaperTarget = PaperHit & { version?: string; annotation?: string };
export type KnowledgeTarget = { kind: 'node'; id: string; profile: string } | { kind: 'create'; evidence: EvidenceRef; quote: string; title: string; interpretation: string };
export function ReaderKnowledge({ api, profile, annotation, edited, open }: {
  api: KnowledgeAPI; profile: string; annotation: Annotation; edited: boolean; open: (target: KnowledgeTarget) => void;
}) {
  const [links,setLinks] = useState<NodeSummary[]>([]), [offset,setOffset] = useState(0), [total,setTotal] = useState(0), [error,setError] = useState('');
  useEffect(() => {
    let live = true;
    void api.backlinks({ profile, version: annotation.version, annotation: annotation.id, offset }).then(r => {
      if (!live) return;
      if (!r.ok) throw Error(r.message);
      setLinks(r.data.items); setTotal(r.data.total); setError('');
    }).catch(() => { if (live) setError('Linked concepts could not be loaded.'); });
    return () => { live = false; };
  }, [api,profile,annotation.id,annotation.version,offset]);
  return <section className="source-concepts" aria-label="Linked concepts">
    <h4>Linked concepts</h4>
    <button type="button" disabled={edited || annotation.status !== 'resolved'} onClick={() => open({ kind: 'create',
      evidence: { version: annotation.version, annotation: annotation.id }, quote: annotation.fragments[0]!.quote,
      title: annotation.label, interpretation: annotation.note })}>Create concept from highlight</button>
    {edited && <p>Save your note to carry its wording into a concept.</p>}
    {links.map(link => <button key={link.id} disabled={edited} onClick={() => open({ kind: 'node', id: link.id, profile })}>{link.title}{link.archived && ' (archived)'}</button>)}
    <Pager offset={offset} total={total} step={knowledgeLimits.page} move={setOffset} />
    {error && <p role="alert">{error}</p>}
  </section>;
}
export function Pager({ offset, total, step, move }: { offset: number; total: number; step: number; move: (offset: number) => void }) {
  if (total <= step && !offset) return null;
  return <div className="knowledge-pager"><button type="button" disabled={!offset} onClick={() => move(Math.max(0,offset-step))}>Previous</button>
    <span>{Math.min(offset+1,total)}–{Math.min(offset+step,total)} of {total}</span>
    <button type="button" disabled={offset+step>=total} onClick={() => move(offset+step)}>Next</button></div>;
}
