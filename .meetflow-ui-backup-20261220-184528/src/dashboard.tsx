import {Link,useSearchParams} from 'react-router-dom'
import {useQuery} from '@tanstack/react-query'
import {Mic,Upload,CalendarDays,Clock3,CheckSquare,Layers3,ArrowRight,FileText,AudioLines,Plus,Search} from 'lucide-react'
import {api,formatDate,formatDuration,errorText} from './api'
import {useApp} from './context'
import type {Analytics,Meeting,Task} from './types'
import {Badge,Button,Empty,PageHeading,WaveArt} from './components/ui'
export function useMeetings(){return useQuery({queryKey:['meetings'],queryFn:()=>api<Meeting[]>('/meetings')})}
export function useTasks(){return useQuery({queryKey:['tasks'],queryFn:()=>api<Task[]>('/tasks')})}
export function Overview(){
 const {user}=useApp(),ms=useMeetings(),ts=useTasks()
 const a=useQuery({queryKey:['analytics'],queryFn:()=>api<Analytics>('/analytics')})
 const date=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})
 const hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
 const stats=[{label:'Total meetings',value:a.data?.meetings,icon:Layers3,tone:'lavender'},
 {label:'Recording time',value:a.data?formatDuration(a.data.duration):undefined,icon:Clock3,tone:'peach'},
 {label:'Tasks generated',value:a.data?.tasks,icon:CheckSquare,tone:'sage'},
 {label:'Pending tasks',value:a.data?.pending,icon:CalendarDays,tone:'rose'}]
 const upcoming=ts.data?.filter(t=>t.status!=='Completed').sort((x,y)=>(x.deadline||'9999').localeCompare(y.deadline||'9999')).slice(0,4)||[]
 return <><PageHeading eyebrow="WORKSPACE OVERVIEW" title={greeting+', '+(user?.name.split(' ')[0]||'there')+'.'} description={date}/>
 <section className="quick-banner"><div className="quick-copy"><div className="eyebrow"><span className="eyebrow-line"/> NEW MEETING</div><h2>Capture the conversation.</h2><p>Record or upload audio to turn your meeting into a report and actionable tasks.</p>
 <div className="actions"><Link className="btn primary" to="/app/new?mode=record"><Mic size={17}/> Record meeting</Link><Link className="btn secondary" to="/app/new?mode=upload"><Upload size={17}/> Upload audio</Link></div></div>
 <div className="banner-art" aria-hidden="true"><div className="art-orbit a"/><div className="art-orbit b"/><div className="art-orbit c"/><WaveArt small/><span className="art-caption"><AudioLines size={14}/> AUDIO WORKSPACE</span></div></section>
 <section className="stats-strip" aria-label="Workspace statistics">{stats.map(({label,value,icon:Icon,tone})=><div className="stat" key={label}><span className={'stat-icon '+tone}><Icon size={20}/></span><div><span className="stat-label">{label}</span><strong>{a.isError?'—':value??'…'}</strong></div></div>)}</section>
 {a.isError&&<div className="alert error" role="alert">{errorText(a.error)} <Button variant="ghost" onClick={()=>a.refetch()}>Retry</Button></div>}
 <div className="overview-grid"><section className="surface"><div className="section-head"><div><div className="eyebrow">YOUR LIBRARY</div><h2>Recent meetings</h2></div><Link className="subtle-link" to="/app/meetings">View all <ArrowRight size={15}/></Link></div>
 {ms.isLoading?<p className="muted">Loading meetings…</p>:ms.isError?<div className="alert error">Could not load meetings. <Button variant="ghost" onClick={()=>ms.refetch()}>Retry</Button></div>:ms.data?.length?<div className="meeting-list">{ms.data.slice(0,5).map(m=><MeetingRow key={m.id} meeting={m}/>)}</div>:<Empty icon={<FileText size={23}/>} title="No meetings yet" action={<Link className="btn secondary" to="/app/new"><Plus size={16}/> Add your first meeting</Link>}>Your recent meetings and reports will appear here.</Empty>}</section>
 <section className="surface"><div className="section-head"><div><div className="eyebrow">FOLLOW THROUGH</div><h2>Upcoming tasks</h2></div><Link className="subtle-link" to="/app/tasks">View all <ArrowRight size={15}/></Link></div>
 {ts.isLoading?<p>Loading tasks…</p>:ts.isError?<p role="alert">Could not load tasks. <button onClick={()=>ts.refetch()}>Retry</button></p>:upcoming.length?<div className="task-mini-list">{upcoming.map(t=><Link key={t.id} to="/app/tasks"><strong>{t.title}</strong><small>{t.assignee} · {t.deadline?formatDate(t.deadline):'No deadline'}</small></Link>)}</div>:<Empty icon={<CheckSquare size={23}/>} title="Nothing pending">Tasks extracted from meetings will be shown here.</Empty>}</section></div>
 {ms.data?.some(m=>m.summary)&&<section className="surface spaced"><div className="section-head"><h2>Recent summaries</h2></div>{ms.data.filter(m=>m.summary).slice(0,3).map(m=><Link className="summary-preview" key={m.id} to={'/app/meetings/'+m.id}><strong>{m.title}</strong><p>{m.summary}</p></Link>)}</section>}</>
}
export function MeetingRow({meeting:m}:{meeting:Meeting}){
 return <Link className="meeting-row" to={m.job_id&&m.status!=='complete'?'/app/processing/'+m.job_id:'/app/meetings/'+m.id}>
 <span className="row-icon"><FileText size={19}/></span><span className="row-main"><strong>{m.title}</strong><small>{formatDate(m.created_at)} · {formatDuration(m.duration)} · {m.kind}</small></span><Badge>{m.status}</Badge><ArrowRight className="row-arrow" size={16}/></Link>
}
export function Meetings(){
 const ms=useMeetings(),[params,setParams]=useSearchParams(),[status,setStatus]=__importState('all'),[sort,setSort]=__importState('newest')
 const q=params.get('q')||''
 const list=(ms.data||[]).filter(m=>(m.title+' '+m.summary+' '+m.participants.join(' ')).toLowerCase().includes(q.toLowerCase())&&(status==='all'||m.status===status)).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):sort==='oldest'?a.id-b.id:b.id-a.id)
 return <><PageHeading eyebrow="MEETING LIBRARY" title="All meetings" description="Find recordings, reports and their linked work." action={<Link className="btn primary" to="/app/new"><Plus size={17}/> New meeting</Link>}/>
 <div className="filter-bar"><label className="search-box"><Search size={17}/><input placeholder="Search meetings" value={q} onChange={e=>setParams(e.target.value?{q:e.target.value}:{})}/></label>
 <select aria-label="Filter meeting status" value={status} onChange={e=>setStatus(e.target.value)}>{['all','complete','running','queued','failed','draft'].map(s=><option key={s} value={s}>{s==='all'?'All statuses':s}</option>)}</select>
 <select aria-label="Sort meetings" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option></select></div>
 <section className="surface">{ms.isLoading?<p>Loading…</p>:ms.isError?<p role="alert">{errorText(ms.error)} <button onClick={()=>ms.refetch()}>Retry</button></p>:list.length?list.map(m=><MeetingRow key={m.id} meeting={m}/>):<Empty title="No meetings found">Add a meeting or change your search filters.</Empty>}</section></>
}
import {useState as __importState} from 'react'
