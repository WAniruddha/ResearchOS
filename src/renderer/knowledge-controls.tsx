import { useEffect, useState, type DependencyList, type FormEvent, type ReactNode } from 'react';
import type { DesktopAPI } from '../contracts/desktop';
import type { EvidenceInfo, KnowledgeAPI, NodeSummary } from '../contracts/knowledge';
import type { EvidenceRef } from '../domain/knowledge';
import { annotationLimits } from '../domain/annotations';
import { knowledgeLimits } from '../domain/knowledge';
import { Pager, type PaperTarget } from './KnowledgeLinks';

type Reply<T> = { ok: true; data: T } | { ok: false; message: string };
export async function read<T>(request: Promise<Reply<T>>) {
  const result = await request;
  if (!result.ok) throw Error(result.message);
  return result.data;
}
export function useRead<T>(load: () => Promise<T>, dependencies: DependencyList) {
  const [data,setData] = useState<T | null>(null), [error,setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    void load().then(next => { if (live) setData(next); }).catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not read this record.'); });
    return () => { live = false; };
  }, dependencies);
  return { data, error };
}
export function usePageOffset(scope: string) {
  const [page,setPage] = useState({ scope, offset: 0 });
  return [page.scope === scope ? page.offset : 0, (offset: number) => setPage({ scope, offset })] as const;
}
export function Feedback({ error, loading }: { error: string; loading?: boolean }) {
  if (error) return <p role="alert">{error}</p>;
  return loading ? <p role="status">Loading…</p> : null;
}
export function SaveForm({ submit, children, label, cancel }: { submit: () => Promise<void>; children: ReactNode; label: string; cancel: () => void }) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { await submit(); } catch (e) { setError(e instanceof Error ? e.message : 'The change could not be saved.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={e => void save(e)} className="knowledge-form"><fieldset disabled={busy}>{children}
    <Feedback error={error} /><div className="knowledge-actions"><button className="primary" type="submit">{label}</button>
      <button type="button" onClick={cancel}>Cancel</button></div></fieldset></form>;
}
export function NodePicker({ api, profile, kind = 'all', label, value, choose, omit, required = false, initial }: {
  api: KnowledgeAPI; profile: string; kind?: 'all'|'paper'; label: string; value: string; choose: (id: string) => void;
  omit?: string; required?: boolean; initial?: NodeSummary | undefined;
}) {
  const [search,setSearch] = useState(''), [offset,setOffset] = useState(0);
  const { data,error } = useRead(() => read(api.nodes({ profile,kind,search,topic:'',offset })),[api,profile,kind,search,offset]);
  const [picked,remember] = useState<NodeSummary | undefined>(initial);
  const options = (data?.items ?? []).filter(n => n.id !== omit);
  if (picked && picked.id === value && !options.some(n => n.id === value)) options.unshift(picked);
  return <div className="knowledge-picker"><label>Find {label.toLowerCase()}<input type="search" value={search} maxLength={160}
    onChange={e => {setSearch(e.target.value);setOffset(0);}} /></label><label>{label}<select aria-label={label} required={required} value={value} onChange={e => { remember(options.find(n => n.id === e.target.value)); choose(e.target.value); }}>
    <option value="">Choose…</option>{options.map(n => <option key={n.id} value={n.id}>{n.title}{n.archived && ' (archived)'}</option>)}</select></label>
    <Pager offset={offset} total={data?.total ?? 0} step={knowledgeLimits.page} move={setOffset} /><Feedback error={error}/></div>;
}
export const toRef = (info: EvidenceInfo | null): EvidenceRef | null => info && ({ version: info.version, annotation: info.annotation });
export function OpenEvidence({ evidence, openPaper }: { evidence: EvidenceInfo; openPaper: (target: PaperTarget) => void }) {
  return <div className="knowledge-evidence"><blockquote>{evidence.quote}</blockquote>
    <span>{evidence.title} · p. {evidence.pageLabel}</span>{evidence.state === 'available' ?
      <button type="button" onClick={() => openPaper({ id: evidence.source, title: evidence.title, page: evidence.page, version: evidence.version, annotation: evidence.annotation })}>Open source highlight</button>
      : <p role="status">{evidence.state === 'paper-archived' ? 'Source paper archived.' : 'Original highlight deleted.'} Saved passage retained.</p>}</div>;
}
export function EvidencePicker({ desktop, profile, source, value, choose, original }: { desktop: DesktopAPI; profile: string; source?: string;
  value: EvidenceRef | null; choose: (value: EvidenceRef | null) => void; original?: EvidenceInfo | null | undefined }) {
  const [selected,setSelected] = useState(''), [offset,setOffset] = useState(0);
  const papers = useRead(() => read(desktop.library!.list({profile})),[desktop,profile]);
  const paper = papers.data?.find(p => source !== undefined ? p.id === source : selected ? p.id === selected : p.version === value?.version);
  const highlights = useRead(async () => paper ? read(desktop.annotations!.list({ profile, version: paper.version, order: 'reading', offset }))
    : {items: [],total: 0},[desktop,profile,paper?.version,offset]);
  const choices = highlights.data?.items ?? [];
  return <div className="knowledge-picker">{source === undefined && <label>Evidence paper<select aria-label="Evidence paper" value={paper?.id ?? ''} onChange={e => {
    setSelected(e.target.value);setOffset(0);choose(null);
  }}><option value="">No evidence paper</option>{papers.data?.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
    {(paper || value) && <label>Evidence highlight<select aria-label="Evidence highlight" value={value?.annotation ?? ''} onChange={e => choose(e.target.value && paper ? {version:paper.version,annotation:e.target.value} : null)}>
      <option value="">No highlight</option>{value && !choices.some(v => v.id === value.annotation) &&
        <option value={value.annotation}>{original?.quote ?? 'Selected highlight'}</option>}
      {choices.map(a => <option key={a.id} value={a.id}>p. {a.pageLabel} · {a.label || a.preview}</option>)}</select></label>}
    <Pager offset={offset} total={highlights.data?.total ?? 0} step={annotationLimits.pageSize} move={setOffset} />
    <Feedback error={papers.error || highlights.error}/></div>;
}
