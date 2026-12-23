import { lazy, Suspense, useCallback, useState } from 'react';
import type { DesktopAPI } from '../contracts/desktop';
import type { GraphResult, KnowledgeAPI } from '../contracts/knowledge';
import { edgeStatus, knowledgeLimits, relations, type EvidenceRef, type Filter, type Status } from '../domain/knowledge';
import type { Theme } from '../domain/workspace';
const KnowledgeDiagram = lazy(() => import('./KnowledgeDiagram'));
import { Maps, Matrix } from './KnowledgeCollections';
import { EvidencePicker, Feedback, NodePicker, OpenEvidence, read, SaveForm, toRef, usePageOffset, useRead } from './knowledge-controls';
import { Pager, type KnowledgeTarget, type PaperTarget } from './KnowledgeLinks';
import './knowledge.css';

type Draft = Extract<KnowledgeTarget,{kind:'create'}>;
function ConceptEditor({ api,profile,node,draft,done,cancel }: { api:KnowledgeAPI;profile:string;node?:GraphResult['node']|undefined;
  draft?:Draft|undefined;done:(id:string)=>void;cancel:()=>void }) {
  const [id]=useState(()=>node?.id ?? crypto.randomUUID()),[title,setTitle]=useState(node?.title ?? draft?.title ?? '');
  const [topic,setTopic]=useState(node?.topic ?? ''),[interpretation,setInterpretation]=useState(node?.interpretation ?? draft?.interpretation ?? '');
  const quote=draft?.quote ?? node?.evidence?.quote;
  return <SaveForm label="Save concept" cancel={cancel} submit={async()=>{
    const saved=await read(api.saveConcept({profile,concept:{id,revision:node?.revision ?? 0,title,topic,interpretation,evidence:draft?.evidence ?? toRef(node?.evidence ?? null)}}));done(saved);
  }}><h3>{node?'Edit concept':'New concept'}</h3>{quote && <div><strong>Source quote</strong><blockquote>{quote}</blockquote></div>}
    <label>Concept title<input autoFocus required value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Topic<input value={topic} maxLength={80} onChange={e=>setTopic(e.target.value)}/></label>
    <label>Your interpretation<textarea aria-label="Your interpretation" rows={3} value={interpretation} maxLength={4096} onChange={e=>setInterpretation(e.target.value)}/></label>
  </SaveForm>;
}
function EdgeEditor({ desktop,profile,node,done,cancel }: {desktop:DesktopAPI; profile:string;node:GraphResult['node'];done:(s:Status)=>void;cancel:()=>void}) {
  const [id]=useState(()=>crypto.randomUUID()),[to,setTo]=useState(''),[relation,setRelation]=useState<typeof relations.enum[keyof typeof relations.enum]>('supports');
  const [reason,setReason]=useState(''),[status,setStatus]=useState<Status>('accepted');
  const [evidence,setEvidence]=useState<EvidenceRef|null>(node.evidence?.state==='available'?toRef(node.evidence):null);
  return <SaveForm label="Save relationship" cancel={cancel} submit={async()=>{
    await read(desktop.knowledge!.addEdge({profile,edge:{id,from:node.id,to,relation,reason,status,evidence}}));done(status);
  }}><h3>Relationship from {node.title}</h3><label>Relationship type<select aria-label="Relationship type" value={relation} onChange={e=>setRelation(relations.parse(e.target.value))}>
    {relations.options.map(r=><option key={r}>{r}</option>)}</select></label>
    <NodePicker api={desktop.knowledge!} profile={profile} omit={node.id} label="Target node" value={to} choose={setTo} required/>
    <label>Reason<textarea aria-label="Reason" rows={2} required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <label>Relationship status<select aria-label="Relationship status" value={status} onChange={e=>setStatus(edgeStatus.parse(e.target.value))}>{edgeStatus.options.map(s=><option key={s}>{s}</option>)}</select></label>
    <EvidencePicker desktop={desktop} profile={profile} value={evidence} choose={setEvidence} original={node.evidence}/>
  </SaveForm>;
}
type View = 'Connections'|'Maps of content'|'Synthesis matrix';
interface Props { desktop:DesktopAPI|undefined; theme:Theme;target:KnowledgeTarget|null;rememberNode:(id:string,profile:string)=>void;openPaper:(p:PaperTarget)=>void }
export function Knowledge(props:Props) {
  const [retry,setRetry]=useState(0);
  const profile=useRead(async()=>{
    if(!props.desktop?.knowledge) throw Error('Knowledge is unavailable.');
    const workspace=await read(props.desktop.workspace.listTree());
    if(workspace.needsRecovery) throw Error('Restore the workspace in Pages to open Knowledge.');
    return workspace.profile;
  },[props.desktop,retry]);
  return profile.data && props.desktop?.knowledge ? <Workspace {...props} desktop={props.desktop} api={props.desktop.knowledge} profile={profile.data}/> :
    <div><Feedback error={profile.error} loading={!profile.error}/>{profile.error && <button onClick={()=>setRetry(n=>n+1)}>Retry</button>}</div>;
}
function Workspace({ desktop,api,profile,theme,target,rememberNode,openPaper }: Omit<Props,'desktop'> & {desktop:DesktopAPI;api:KnowledgeAPI;profile:string}) {
  const [view,setView]=useState<View>('Connections'),[topic,setTopic]=useState(''),[kind,setKind]=useState<Filter['kind']>('all');
  const [search,setSearch]=useState(''),[offset,setOffset]=useState(0),[generation,refresh]=useState(0);
  const [selected,setSelected]=useState(target?.kind==='node' && target.profile===profile?target.id:'');
  const [draft,setDraft]=useState<Draft | null | undefined>(target?.kind==='create'?target:undefined);
  const [message,setMessage]=useState('');
  const list=useRead(()=>read(api.nodes({profile,kind,topic,search,offset})),[api,profile,kind,topic,search,offset,generation]);
  const select=useCallback((id:string)=>{setView('Connections');setSelected(id);rememberNode(id,profile);setDraft(undefined);setMessage('');},[rememberNode,profile]);
  const current=selected || list.data?.items[0]?.id;
  return <section className="knowledge" aria-label="Knowledge workspace">
    <div className="knowledge-bar"><div className="knowledge-tabs" role="group" aria-label="Knowledge views">
      {(['Connections','Maps of content','Synthesis matrix'] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>{setView(v);setDraft(undefined);setMessage('');}}>{v}</button>)}</div>
      <label>Filter by topic<input type="search" maxLength={80} value={topic} onChange={e=>{setTopic(e.target.value);setOffset(0);}}/></label></div>
    {view==='Connections' ? <div className="knowledge-layout"><section className="knowledge-directory" aria-label="Node directory">
      <div className="knowledge-title"><h2>Nodes</h2><button onClick={()=>{setDraft(null);setMessage('');}}>New concept</button></div>
      <label>Find a node<input type="search" value={search} maxLength={160} onChange={e=>{setSearch(e.target.value);setOffset(0);}}/></label>
      <label>Entity type<select aria-label="Entity type" value={kind} onChange={e=>{setKind(e.target.value as Filter['kind']);setOffset(0);}}>
        <option value="all">All entities</option><option value="concept">Concepts</option><option value="paper">Papers</option></select></label>
      <Feedback error={list.error} loading={!list.data}/>{list.error && <button onClick={()=>refresh(n=>n+1)}>Reload nodes</button>}
      {list.data && !list.data.total && <p>No matching nodes. Create a concept here or from a saved PDF highlight.</p>}
      <ul className="node-list">{list.data?.items.map(n=><li key={n.id}><button aria-pressed={current===n.id} onClick={()=>select(n.id)}>
        <small>{n.kind}</small>{n.title}</button></li>)}</ul><Pager offset={offset} total={list.data?.total ?? 0} step={knowledgeLimits.page} move={setOffset}/>
    </section><div className="knowledge-detail">{message && <p role="status">{message}</p>}
      {draft!==undefined ? <ConceptEditor key={draft?.evidence.annotation ?? 'standalone'} api={api} profile={profile} draft={draft ?? undefined} cancel={()=>setDraft(undefined)}
        done={id=>{select(id);refresh(n=>n+1);setMessage('Concept saved.');}}/> : current ?
        <NodeView key={current} desktop={desktop} api={api} profile={profile} id={current} kind={kind} topic={topic} generation={generation}
          refresh={()=>refresh(n=>n+1)} select={select} theme={theme} openPaper={openPaper}/> : null}</div></div>
      : view==='Maps of content'?<Maps desktop={desktop} profile={profile} topic={topic} select={select} openPaper={openPaper}/>:
        <Matrix desktop={desktop} profile={profile} topic={topic} select={select} openPaper={openPaper}/>}
  </section>;
}
interface NodeProps {desktop:DesktopAPI;api:KnowledgeAPI;profile:string;id:string;kind:Filter['kind'];topic:string;generation:number;
  refresh:()=>void;select:(id:string)=>void;theme:Theme;openPaper:(p:PaperTarget)=>void}
function NodeView({desktop,api,profile,id,kind,topic,generation,refresh,select,theme,openPaper}:NodeProps) {
  const [status,setStatus]=useState<Status>('accepted'),[offset,setOffset]=usePageOffset(JSON.stringify([kind,topic,status])),[diagram,setDiagram]=useState(true);
  const [editing,edit]=useState<'concept'|'edge'|'archive'|null>(null),[issue,setIssue]=useState(''),[message,setMessage]=useState('');
  const result=useRead(()=>read(api.graph({profile,id,kind,topic,status,offset})),[api,profile,id,kind,topic,status,offset,generation]);
  async function mutate(action:Promise<unknown>,feedback:string) {
    try {await action;edit(null);setIssue('');setMessage(feedback);refresh();} catch(e) {setIssue(e instanceof Error?e.message:'Could not save.');}
  }
  const graph=result.data;
  if(!graph) return <div><Feedback error={result.error} loading={!result.error}/>{result.error && <button onClick={refresh}>Reload connections</button>}</div>;
  const n=graph.node;
  return <section aria-label="Selected node" className="knowledge-record">
    <div className="knowledge-title"><div><small>{n.kind}{n.topic && ' · '+n.topic}</small><h2>{n.title}</h2></div>
      {!n.archived && n.kind==='concept' && <button onClick={()=>edit('concept')}>Edit concept</button>}</div>
    {n.archived && <p role="status">Archived {n.kind}. Its existing references are retained.</p>}
    {n.interpretation && <p className="interpretation">{n.interpretation}</p>}
    {n.evidence && <OpenEvidence evidence={n.evidence} openPaper={openPaper}/>}
    {n.version && !n.archived && <button onClick={()=>openPaper({id:n.id,title:n.title,page:1,version:n.version!})}>Open paper</button>}
    {n.version && <PaperBacklinks api={api} profile={profile} version={n.version} first={graph.citations} select={select}/>}
    {editing==='concept' && <ConceptEditor api={api} profile={profile} node={n} done={()=>{edit(null);setMessage('Concept saved.');refresh();}} cancel={()=>edit(null)}/>}
    <section className="knowledge-connections" aria-label="One-hop connections"><div className="knowledge-title"><h3>Connections</h3>
      {!n.archived && <button onClick={()=>edit('edge')}>Add relationship</button>}</div>
      {editing==='edge' && <EdgeEditor desktop={desktop} profile={profile} node={n} cancel={()=>edit(null)}
        done={s=>{edit(null);setStatus(s);setOffset(0);setMessage('Relationship saved.');refresh();}}/>}
      <div className="knowledge-bar"><label>Show relationships<select aria-label="Show relationships" value={status} onChange={e=>{setStatus(edgeStatus.parse(e.target.value));setOffset(0);}}>
        <option value="accepted">Accepted</option><option value="proposed">Proposed</option><option value="rejected">Rejected</option></select></label>
        <button aria-pressed={diagram} onClick={()=>setDiagram(!diagram)}>{diagram?'List only':'Show graph'}</button></div>
      {diagram && <Suspense fallback={<p role="status">Loading graph…</p>}><KnowledgeDiagram graph={graph} theme={theme} select={select}/></Suspense>}
      {!graph.total && <p>No {status} connections match these filters.</p>}
      <ul className="edge-list" aria-label="Connection list">{graph.edges.map(e=><li key={e.id}>
        <strong>{e.from===n.id?n.title:e.other.title} → {e.relation} → {e.to===n.id?n.title:e.other.title}</strong>
        <div>{e.reason}</div><small>{e.origin} · {e.status}</small>{e.other.archived && <p>Linked {e.other.kind} archived.</p>}
        <button className="text-link" onClick={()=>select(e.other.id)}>Open {e.other.title}</button>
        {e.evidence && <details><summary>Relationship evidence</summary><OpenEvidence evidence={e.evidence} openPaper={openPaper}/></details>}
        <details><summary>Review status</summary><div className="knowledge-actions">{edgeStatus.options.filter(s=>s!==e.status).map(s=><button key={s}
          disabled={s==='accepted' && (n.archived || e.other.archived)} onClick={()=>void mutate(read(api.reviewEdge({profile,id:e.id,revision:e.revision,status:s})), 'Relationship marked '+s+'.')}>Mark {s}</button>)}</div></details></li>)}</ul>
      <Pager offset={offset} total={graph.total} step={knowledgeLimits.graphPage} move={setOffset}/>
    </section>
    {message && <p role="status">{message}</p>}<Feedback error={issue}/>
    {!n.archived && n.kind==='concept' && (editing==='archive'?<div><p>Archive this concept? Its relationships and map entries will retain its name.</p>
      <button onClick={()=>void mutate(read(api.archiveConcept({profile,id,revision:n.revision})),'Concept archived.')}>Confirm archive</button>
      <button onClick={()=>edit(null)}>Keep concept</button></div>:<button className="text-link" onClick={()=>edit('archive')}>Archive concept</button>)}
  </section>;
}
function PaperBacklinks({api,profile,version,first,select}:{api:KnowledgeAPI;profile:string;version:string;first:GraphResult['citations'];select:(id:string)=>void}) {
  const [offset,setOffset]=useState(0);
  const more=useRead(async()=>offset?read(api.backlinks({profile,version,offset})):first,[api,profile,version,offset,first]);
  if (!first.total) return null;
  return <section aria-label="Source backlinks"><h3>Concepts citing this paper</h3>
    {(offset?more.data:first)?.items.map(c=><button className="text-link" key={c.id} onClick={()=>select(c.id)}>{c.title}{c.archived && ' (archived)'}</button>)}
    <Feedback error={more.error}/><Pager offset={offset} total={first.total} step={knowledgeLimits.page} move={setOffset}/></section>;
}
