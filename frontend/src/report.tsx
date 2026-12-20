import {useEffect,useState} from 'react'
import {motion,AnimatePresence,useReducedMotion} from 'framer-motion'
import {Link,useParams,useNavigate} from 'react-router-dom'
import {useQuery,useQueryClient} from '@tanstack/react-query'
import {Check,Clock3,FileText,RefreshCw,Download,Copy,Pencil,AudioLines,Search,Trash2,ArrowLeft,Mic,Users,ListChecks,ClipboardList,BookOpen,FileCheck2,ArrowRight} from 'lucide-react'
import {api,json,errorText,formatDate,formatDuration,privateBlob} from './api'
import {useApp} from './context'
import {Badge,Button,Confirm,Dialog,Empty,Field,PageHeading} from './components/ui'
import {useTasks} from './dashboard'
import type {Job,Meeting,Transcript,Task} from './types'
const stages=['Audio processing','Transcription','Speaker identification','Meeting analysis','Summary generation','Decision extraction','Action item extraction','Task creation','Report generation']
const descriptions=['Validate and prepare the audio.','Convert speech into timestamped text.','Identify speaker changes when enabled.','Analyze the conversation with the configured AI provider.','Save the meeting summary.','Save supported decisions.','Validate extracted action items.','Create linked tasks.','Prepare the meeting report.']
const stageIcons=[AudioLines,Mic,Users,BookOpen,FileText,Check,ListChecks,ClipboardList,FileCheck2]
const finished=(status:string)=>status==='complete'||status==='skipped'
export function Processing(){
 const id=Number(useParams().id),qc=useQueryClient(),{notify}=useApp(),reduced=useReducedMotion()
 const [review,setReview]=useState<number|null>(null)
 const q=useQuery({queryKey:['job',id],queryFn:()=>api<Job>('/processing/'+id),refetchInterval:q=>['queued','running'].includes(q.state.data?.status||'')?2000:false})
 useEffect(()=>{if(q.data?.status==='complete'){qc.invalidateQueries({queryKey:['meetings']});qc.invalidateQueries({queryKey:['tasks']});qc.invalidateQueries({queryKey:['analytics']})}},[q.data?.status,qc])
 async function retry(){try{setReview(null);await api('/processing/'+id+'/retry',{method:'POST'});await q.refetch();notify('Processing restarted')}catch(e){notify(errorText(e),'error')}}
 async function stopLive(){try{await api('/processing/'+id+'/stop-live',{method:'POST'});await q.refetch();notify('Meeting bot stopped')}catch(e){notify(errorText(e),'error')}}
 if(q.isLoading)return <p role="status">Loading processing status…</p>
 if(q.isError||!q.data)return <div className="alert error" role="alert">{errorText(q.error)} <Button onClick={()=>q.refetch()}>Retry</Button></div>
 const j=q.data,completed=stages.map((s,i)=>finished(j.stages[s])?i:-1).filter(i=>i>=0)
 const active=stages.findIndex(s=>['active','failed'].includes(j.stages[s]))
 const live=active>=0?active:completed.length?completed[completed.length-1]:-1
 const index=review!==null&&completed.includes(review)?review:live
 const status=index>=0?j.stages[stages[index]]:'queued'
 const Icon=index>=0?stageIcons[index]:Clock3
 const progress=j.transcription_progress
 const isReview=review!==null&&index!==live
 const previous=completed.filter(i=>i<index).slice(-1)[0]
 const next=completed.find(i=>i>index)
 const total=Math.round(completed.length/stages.length*100)
 return <div className="processing-page">
 <PageHeading eyebrow="MEETING WORKSPACE" title={j.status==='complete'?'Your report is ready':j.status==='failed'?'Processing needs attention':'Processing your meeting'} description="Follow the current stage or revisit any completed stage."/>
 <section className="process-shell" aria-label="Meeting processing">
 <div className="process-overview"><div><strong>Meeting progress</strong><p>{completed.length} of {stages.length} stages finished</p></div><span className="process-percent">{total}%</span></div>
 <progress aria-label="Overall processing progress" value={completed.length} max={stages.length}/>
 <div className="process-live-label" aria-live="polite">{isReview?'Reviewing a finished stage':j.status==='queued'?'Waiting to start':j.status==='complete'?'Processing complete':j.status==='failed'?'Processing paused':'Live processing'}</div>
 <AnimatePresence mode="wait" initial={false}>
 {index>=0?<motion.article key={index+'-'+status} data-step={index} className={'process-card '+status}
 initial={reduced?false:{opacity:0,y:10,scale:.99}} animate={{opacity:1,y:0,scale:1}} exit={reduced?undefined:{opacity:0,y:-6}}
 transition={{duration:reduced?0:.22}}>
 <div className="process-copy"><span className="step-kicker">STAGE {String(index+1).padStart(2,'0')} OF {stages.length}</span>
 <h2>{stages[index]}</h2><p>{descriptions[index]}</p>
 <div className="process-status"><Badge>{status}</Badge>{status==='active'&&<span className="working-indicator" aria-hidden="true"/>}</div>
 {index===0&&j.live_status&&j.live_status!=='downloaded'&&status==='active'&&<p role="status">Meeting bot · {j.live_status.replaceAll('_',' ')}. Audio will be processed after the meeting ends.</p>}
 {index===1&&status==='active'&&<div className="transcript-progress" role="status">
 <span>{progress?.phase==='loading_model'?'Loading the speech model…':'Transcribing speech…'}{typeof progress?.percent==='number'?' '+progress.percent+'%':''}</span>
 {typeof progress?.percent==='number'&&<progress aria-label="Transcription progress" value={progress.percent} max={100}/>}</div>}
 {status==='skipped'&&<small>This optional stage was skipped for this meeting.</small>}
 </div>
 <div className="stage-art" data-step={index} aria-hidden="true"><Icon size={34} strokeWidth={1.6}/></div>
 </motion.article>:<motion.div key="waiting" className="process-card"><div><h2>Waiting for processing</h2><p>Your recording is queued.</p></div></motion.div>}
 </AnimatePresence>
 {(previous!==undefined||isReview)&&<div className="stage-controls">
 {previous!==undefined&&<Button variant="secondary" onClick={()=>setReview(previous)}><ArrowLeft size={16}/> Previous stage</Button>}
 {isReview&&<Button variant="ghost" onClick={()=>setReview(null)}>Back to live stage <ArrowRight size={16}/></Button>}
 {isReview&&next!==undefined&&<Button variant="secondary" onClick={()=>setReview(next)}>Next finished stage <ArrowRight size={16}/></Button>}
 </div>}
 {completed.length>0&&<div className="finished-stages"><h3>Finished stages</h3><p>Select a stage to review it.</p>
 <div className="stage-history">{completed.map(i=><button key={i} type="button" aria-pressed={index===i} onClick={()=>setReview(i)}><Check size={15}/>{stages[i]}</button>)}</div></div>}
 {j.error&&<div className="alert error" role="alert">{j.error}</div>}
 <div className="actions process-actions">{j.status==='failed'&&(!j.live_status||j.live_status==='downloaded')&&<Button onClick={retry}><RefreshCw size={16}/> Retry failed stage</Button>}
 {j.status==='failed'&&j.live_status&&j.live_status!=='downloaded'&&<Link className="btn primary" to="/app/new">Start a new capture</Link>}
 {['queued','running'].includes(j.status)&&j.live_status&&j.live_status!=='downloaded'&&<Button variant="secondary" onClick={stopLive}>Stop meeting bot</Button>}
 {j.status==='complete'&&<Link className="btn primary" to={'/app/meetings/'+j.meeting_id}><FileText size={17}/> Open report</Link>}
 <Link className="btn secondary" to="/app/meetings">Meeting history</Link></div>
 </section></div>
}
function stamp(s:number){return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')}
async function download(path:string,name:string){const blob=await privateBlob(path),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function ReportPage(){
 const id=Number(useParams().id),nav=useNavigate(),qc=useQueryClient(),{notify}=useApp(),reduced=useReducedMotion()
 const m=useQuery({queryKey:['meeting',id],queryFn:()=>api<Meeting>('/meetings/'+id)})
 const ts=useTasks()
 const [tab,setTab]=useState<'report'|'transcript'>('report'),[edit,setEdit]=useState(false),[del,setDel]=useState(false),[executive,setExecutive]=useState(''),[detailed,setDetailed]=useState(''),[saving,setSaving]=useState(false)
 const tr=useQuery({queryKey:['transcript',id],queryFn:()=>api<Transcript>('/meetings/'+id+'/transcript'),enabled:tab==='transcript'&&m.data?.status==='complete'})
 const [search,setSearch]=useState(''),[audio,setAudio]=useState(''),[speaker,setSpeaker]=useState(''),[name,setName]=useState('')
 useEffect(()=>()=>{if(audio)URL.revokeObjectURL(audio)},[audio])
 async function play(){try{const b=await privateBlob('/meetings/'+id+'/audio');setAudio(URL.createObjectURL(b))}catch(e){notify(errorText(e),'error')}}
 async function save(){setSaving(true);try{await api('/meetings/'+id+'/summary',{method:'PATCH',body:json({executive,detailed})});await m.refetch();setEdit(false);notify('Summary saved')}catch(e){notify(errorText(e),'error')}finally{setSaving(false)}}
 async function exportFile(fmt:string){try{await download('/meetings/'+id+'/export?format='+fmt,'meetflow-'+id+'.'+fmt);notify('Report downloaded')}catch(e){notify(errorText(e),'error')}}
 if(m.isLoading)return <p role="status">Loading meeting…</p>
 if(m.isError||!m.data)return <div className="alert error" role="alert">{errorText(m.error)}</div>
 const v=m.data,r=v.report
 return <><Link className="back-link" to="/app/meetings"><ArrowLeft size={16}/> Meeting history</Link>
 <PageHeading eyebrow="MEETING REPORT" title={v.title} description={formatDate(v.created_at)+' · '+formatDuration(v.duration)+' · '+v.kind} action={<Button variant="ghost" onClick={()=>setDel(true)}><Trash2 size={16}/> Delete</Button>}/>
 {v.status==='draft'?<section className="surface"><Empty title="Recording pending" action={<Link className="btn primary" to={'/app/new?draft='+id+'&mode=upload'}>Add audio</Link>}>This meeting has no recording yet.</Empty></section>:v.status!=='complete'?<section className="surface"><Badge>{v.status}</Badge><p>Review the processing status for this meeting.</p><Link className="btn primary" to={'/app/processing/'+v.job_id}>View processing</Link></section>:<>
 <div className="tabs" role="tablist" aria-label="Meeting views">{(['report','transcript'] as const).map(t=><button role="tab" aria-selected={tab===t} key={t} onClick={()=>setTab(t)}>{t==='report'?'Meeting summary':'Transcript'}{tab===t&&<motion.span aria-hidden='true' className='tab-indicator' layoutId='report-tab' transition={{duration:reduced?0:.22}}/>}</button>)}</div>
 {tab==='report'&&r&&<><div className="report-actions"><Button variant="secondary" onClick={()=>{setExecutive(r.executive);setDetailed(r.detailed);setEdit(true)}}><Pencil size={16}/> Edit summary</Button>
 <Button variant="ghost" onClick={async()=>{try{await navigator.clipboard.writeText(r.executive+'\n\n'+r.detailed);notify('Summary copied')}catch{notify('Could not copy summary','error')}}}><Copy size={16}/> Copy</Button>
 <Button variant="primary" onClick={()=>exportFile('pdf')}><Download size={16}/> PDF</Button><Button variant="ghost" onClick={()=>exportFile('json')}>Export JSON</Button></div>
 <section className="surface report-section"><div className="eyebrow">OVERVIEW</div><h2>Executive summary</h2><p className="prose">{r.executive}</p><h2>Detailed summary</h2><p className="prose">{r.detailed}</p></section>
 <details className="surface report-details spaced"><summary><span>Discussion details</span><span className="details-hint">Topics, points, risks and follow-ups</span></summary>
 <div className="report-grid">{([['Discussion topics',r.topics],['Important points',r.points],['Risks and blockers',r.risks],['Follow-up suggestions',r.followups]] as [string,string[]][]).map(([label,items])=><section className="report-section" key={label}><h3>{label}</h3>{items.length?<ul>{items.map((x,i)=><li key={i}>{x}</li>)}</ul>:<p className="muted">None identified.</p>}</section>)}</div></details>
 <section className="surface spaced"><h2>Decisions</h2>{v.decisions.length?<ul>{v.decisions.map((d,i)=><li key={i}>{d.text}<small className="evidence">“{d.evidence}”</small></li>)}</ul>:<p className="muted">No supported decisions identified.</p>}</section>
 <section className="surface spaced"><h2>Action items</h2>{(ts.data||[]).filter(t=>t.meeting_id===id).map((t:Task)=><div className="task-mini" key={t.id}><strong>{t.title}</strong><span>{t.assignee} · {t.deadline?formatDate(t.deadline):'No deadline'}</span><Badge>{t.status}</Badge></div>)}
 {!ts.data?.some(t=>t.meeting_id===id)&&<p className="muted">No tasks linked to this meeting.</p>}<Link className="subtle-link" to="/app/tasks">Manage tasks →</Link></section>
 <section className="surface spaced"><h2>Participants</h2><p>{v.participants.join(', ')||'No participants specified'}</p></section></>}
 {tab==='transcript'&&<section className="surface form-stack"><div className="section-head"><h2>Transcript</h2>{v.has_audio&&!audio&&<Button variant="secondary" onClick={play}>Load audio</Button>}</div>
 {audio&&<audio controls src={audio}/>}
 {tr.isLoading?<p>Loading transcript…</p>:tr.isError?<p role="alert">{errorText(tr.error)}</p>:tr.data&&<>
 <p className="muted">Language · {tr.data.language} · {tr.data.speaker_mode==='automatic'?'Automatic speaker labels are unconfirmed':'Speaker identification unavailable'}</p>
 <label className="search-box"><Search size={17}/><input placeholder="Search transcript" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {tr.data.segments.filter(s=>s.text.toLowerCase().includes(search.toLowerCase())).map(s=><div className="segment" key={s.id}><span className="timestamp">{stamp(s.start)}</span><div><strong>{s.speaker||'Speaker unavailable'} {s.confirmed&&'· Confirmed'}</strong><p>{s.text}</p></div></div>)}
 {tr.data.speaker_mode==='automatic'&&<Button variant="secondary" onClick={()=>setSpeaker(tr.data?.segments.find(s=>s.speaker)?.speaker||'')}>Correct speaker labels</Button>}</>}</section>}</>}
 {edit&&<Dialog title="Edit summary" dirty={executive!==r?.executive||detailed!==r?.detailed} onClose={()=>setEdit(false)}><div className="form-stack"><Field label="Executive summary"><textarea rows={5} value={executive} onChange={e=>setExecutive(e.target.value)}/></Field><Field label="Detailed summary"><textarea rows={8} value={detailed} onChange={e=>setDetailed(e.target.value)}/></Field><Button disabled={saving} onClick={save}>Save summary</Button></div></Dialog>}
 {speaker&&<Dialog title="Correct speaker label" onClose={()=>setSpeaker('')}><div className="form-stack"><Field label="Automatic label"><select value={speaker} onChange={e=>setSpeaker(e.target.value)}>{Array.from(new Set(tr.data?.segments.map(s=>s.speaker).filter(Boolean))).map(s=><option key={s!} value={s!}>{s}</option>)}</select></Field><Field label="Confirmed name"><input value={name} onChange={e=>setName(e.target.value)}/></Field>
 <Button disabled={!name.trim()} onClick={async()=>{try{await api('/meetings/'+id+'/speakers',{method:'PATCH',body:json({label:speaker,name})});await tr.refetch();setSpeaker('');setName('');notify('Speaker updated')}catch(e){notify(errorText(e),'error')}}}>Save label</Button></div></Dialog>}
 {del&&<Confirm title="Delete meeting?" onClose={()=>setDel(false)} onConfirm={async()=>{await api('/meetings/'+id,{method:'DELETE'});qc.invalidateQueries();nav('/app/meetings');notify('Meeting deleted')}}>The recording, transcript, report and linked tasks will be permanently deleted.</Confirm>}</>
}

