import { useState } from 'react';
import type { DesktopAPI } from '../contracts/desktop';
import type { MapRecord, MatrixRecord, NodeSummary } from '../contracts/knowledge';
import { knowledgeLimits, matrixFields, type EvidenceRef } from '../domain/knowledge';
import { EvidencePicker, Feedback, NodePicker, OpenEvidence, read, SaveForm, toRef, usePageOffset, useRead } from './knowledge-controls';
import { Pager, type PaperTarget } from './KnowledgeLinks';

interface Props { desktop: DesktopAPI; profile: string; topic: string; openPaper: (paper: PaperTarget) => void; select: (id: string) => void }
const fieldName = (name: string) => name[0]!.toUpperCase()+name.slice(1);
function MapEditor({ desktop,profile,initial,done,cancel }: Pick<Props,'desktop'|'profile'> & { initial:MapRecord|null;done:()=>void;cancel:()=>void }) {
  const [id] = useState(() => initial?.id ?? crypto.randomUUID()), [title,setTitle] = useState(initial?.title ?? ''), [topic,setTopic] = useState(initial?.topic ?? '');
  const [members,setMembers] = useState<NodeSummary[]>(initial?.members ?? []);
  const [add,setAdd] = useState(''), [issue,setIssue] = useState('');
  async function addMember() {
    if (!add || members.some(n => n.id===add)) return;
    try {
      const {node}=await read(desktop.knowledge!.graph({ profile,id:add,status:'accepted',kind:'all',topic:'',offset:0 }));
      setMembers(previous=>previous.some(n=>n.id===node.id)?previous:[...previous,node]);setAdd('');setIssue('');
    } catch {setIssue('This member could not be added.');}
  }
  function earlier(index:number) {
    const next=[...members]; [next[index-1],next[index]]=[next[index]!,next[index-1]!];setMembers(next);
  }
  return <SaveForm label="Save map" cancel={cancel} submit={async()=>{
    if (!members.length) throw Error('Add at least one paper or concept.');
    await read(desktop.knowledge!.saveMap({profile,map:{id,title,topic,revision:initial?.revision ?? 0,members:members.map(n=>n.id)}}));done();
  }}><label>Map title<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Map topic<input maxLength={80} value={topic} onChange={e=>setTopic(e.target.value)}/></label>
    <NodePicker api={desktop.knowledge!} profile={profile} label="Map member" value={add} choose={setAdd}/>
    <button type="button" disabled={!add || members.length>=knowledgeLimits.members || members.some(n=>n.id===add)} onClick={()=>void addMember()}>Add member</button>
    <ol>{members.map((n,i)=><li key={n.id}>{n.title}{n.archived && ' (archived)'} <button type="button" disabled={!i} onClick={()=>earlier(i)}>Move earlier</button>
      <button type="button" onClick={()=>setMembers(members.filter(m=>m.id!==n.id))}>Remove member</button></li>)}</ol><Feedback error={issue}/></SaveForm>;
}
export function Maps({ desktop,profile,topic,select }: Props) {
  const [offset,setOffset]=usePageOffset(topic),[generation,refresh]=useState(0),[editing,edit]=useState<MapRecord|null|undefined>();
  const [message,setMessage]=useState('');
  const list=useRead(()=>read(desktop.knowledge!.maps({profile,topic,offset})),[desktop,profile,topic,offset,generation]);
  return <section aria-label="Maps of content"><div className="knowledge-title"><h2>Maps of content</h2><button onClick={()=>{edit(null);setMessage('');}}>New map</button></div>
    {editing!==undefined && <MapEditor key={editing?.id ?? 'new'} desktop={desktop} profile={profile} initial={editing} cancel={()=>edit(undefined)}
      done={()=>{edit(undefined);refresh(n=>n+1);setMessage('Map saved.');}}/>}
    <Feedback error={list.error} loading={!list.data}/>{message && <p role="status">{message}</p>}
    {list.data && !list.data.total && <p>No maps match this topic. Choose New map to collect papers and concepts in reading order.</p>}
    {list.data?.items.map(m=><article className="knowledge-card" key={m.id}><div className="knowledge-title"><h3>{m.title}</h3><button onClick={()=>edit(m)}>Edit map</button></div>
      {m.topic && <p>{m.topic}</p>}<ol>{m.members.map(n=><li key={n.id}><button className="text-link" onClick={()=>select(n.id)}>{n.title}</button>{n.archived && ' (archived)'}</li>)}</ol></article>)}
    <Pager offset={offset} total={list.data?.total ?? 0} step={knowledgeLimits.page} move={setOffset}/></section>;
}
function RowEditor({ desktop,profile,initial,done,cancel }: Pick<Props,'desktop'|'profile'> & { initial:MatrixRecord|null;done:()=>void;cancel:()=>void }) {
  const [id]=useState(()=>initial?.id ?? crypto.randomUUID()), [source,setSource]=useState(initial?.source ?? '');
  const [evidence,setEvidence]=useState<EvidenceRef|null>(toRef(initial?.evidence ?? null));
  const [values,setValues]=useState(()=>({theme:initial?.theme ?? '',method:initial?.method ?? '',assumptions:initial?.assumptions ?? '',
    findings:initial?.findings ?? '',limitations:initial?.limitations ?? '',relevance:initial?.relevance ?? ''}));
  return <SaveForm label="Save matrix entry" cancel={cancel} submit={async()=>{
    await read(desktop.knowledge!.saveRow({profile,row:{id,revision:initial?.revision ?? 0,source,evidence,...values}}));done();
  }}><NodePicker api={desktop.knowledge!} profile={profile} kind="paper" label="Source paper" value={source} initial={initial?.paper} required
    choose={id=>{setSource(id);setEvidence(null);}}/>
    {source && <EvidencePicker key={source} desktop={desktop} profile={profile} source={source} value={evidence} original={initial?.evidence} choose={setEvidence}/>}
    <div className="matrix-fields">{matrixFields.map(f=><label key={f}>{fieldName(f)}{f==='theme' ?
      <input required maxLength={160} value={values[f]} onChange={e=>setValues({...values,[f]:e.target.value})}/> :
      <textarea aria-label={fieldName(f)} rows={2} maxLength={4096} value={values[f]} onChange={e=>setValues({...values,[f]:e.target.value})}/>}</label>)}</div>
  </SaveForm>;
}
export function Matrix({ desktop,profile,topic,openPaper,select }:Props) {
  const [offset,setOffset]=usePageOffset(topic),[generation,refresh]=useState(0),[editing,edit]=useState<MatrixRecord|null|undefined>(),[message,setMessage]=useState('');
  const list=useRead(()=>read(desktop.knowledge!.matrix({profile,topic,offset})),[desktop,profile,topic,offset,generation]);
  return <section aria-label="Synthesis matrix"><div className="knowledge-title"><h2>Synthesis matrix</h2><button onClick={()=>{edit(null);setMessage('');}}>New matrix entry</button></div>
    {editing!==undefined && <RowEditor key={editing?.id ?? 'new'} desktop={desktop} profile={profile} initial={editing} cancel={()=>edit(undefined)}
      done={()=>{edit(undefined);refresh(n=>n+1);setMessage('Matrix entry saved.');}}/>}
    <Feedback error={list.error} loading={!list.data}/>{message && <p role="status">{message}</p>}
    {list.data && !list.data.total && <p>No entries match this topic. Choose New matrix entry to compare findings from a paper.</p>}
    {!!list.data?.items.length && <div className="matrix-scroll" tabIndex={0} aria-label="Scrollable comparison table"><table><caption>Literature comparison</caption><thead><tr>
      <th scope="col">Source</th>{matrixFields.map(f=><th key={f} scope="col">{fieldName(f)}</th>)}<th scope="col">Evidence</th></tr></thead>
      <tbody>{list.data.items.map(row=><tr key={row.id}><th scope="row"><button className="text-link" onClick={()=>select(row.source)}>{row.paper.title}</button>
        {row.paper.archived && ' (archived)'}<button onClick={()=>edit(row)}>Edit entry</button></th>
        {matrixFields.map(f=><td key={f}>{row[f] || '—'}</td>)}<td>{row.evidence ? <OpenEvidence evidence={row.evidence} openPaper={openPaper}/> : 'Paper only'}</td></tr>)}</tbody></table></div>}
    <Pager offset={offset} total={list.data?.total ?? 0} step={knowledgeLimits.page} move={setOffset}/></section>;
}
