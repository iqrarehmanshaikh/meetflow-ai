import {useState} from 'react'
import {Link} from 'react-router-dom'
import {useQuery,useQueryClient} from '@tanstack/react-query'
import {ChevronLeft,ChevronRight,Save} from 'lucide-react'
import {ResponsiveContainer,BarChart,Bar,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts'
import {useTasks} from './dashboard'
import {api,json,errorText,formatDate,formatDuration,token} from './api'
import {useApp} from './context'
import {Badge,Button,Dialog,Empty,Field,PageHeading} from './components/ui'
import type {Analytics,Task,Preferences,User} from './types'
function dateKey(d:Date){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function shift(d:Date,n:number){const r=new Date(d);r.setDate(r.getDate()+n);return r}
export function Calendar(){
 const q=useTasks(),[cursor,setCursor]=useState(new Date()),[view,setView]=useState<'month'|'week'>('month'),[selected,setSelected]=useState<Task|null>(null)
 const first=view==='month'?new Date(cursor.getFullYear(),cursor.getMonth(),1):cursor
 const start=shift(first,-((first.getDay()+6)%7)),count=view==='month'?Math.ceil((((first.getDay()+6)%7)+new Date(cursor.getFullYear(),cursor.getMonth()+1,0).getDate())/7)*7:7
 const overdue=(q.data||[]).filter(t=>t.deadline&&t.deadline<dateKey(new Date())&&t.status!=='Completed')
 function move(n:number){setCursor(view==='month'?new Date(cursor.getFullYear(),cursor.getMonth()+n,1):shift(cursor,n*7))}
 return <><PageHeading eyebrow="SCHEDULE" title="Calendar" description="See meeting-related deadlines and upcoming work."/>
 <section className="surface"><div className="section-head"><h2>{cursor.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</h2>
 <div className="actions"><Button variant="ghost" aria-label="Previous period" onClick={()=>move(-1)}><ChevronLeft size={18}/></Button><Button variant="secondary" onClick={()=>setCursor(new Date())}>Today</Button><Button variant="ghost" aria-label="Next period" onClick={()=>move(1)}><ChevronRight size={18}/></Button></div></div>
 <div className="segmented calendar-toggle"><button aria-pressed={view==='month'} onClick={()=>setView('month')}>Month</button><button aria-pressed={view==='week'} onClick={()=>setView('week')}>Week</button></div>
 {q.isError&&<p role="alert">{errorText(q.error)}</p>}
 <div className="calendar-grid">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div className="weekday" key={d}>{d}</div>)}
 {Array.from({length:count},(_,i)=>{const d=shift(start,i),key=dateKey(d);return <div key={key} className={'day '+(key===dateKey(new Date())?'today':'')+(d.getMonth()!==cursor.getMonth()&&view==='month'?' outside':'')}><strong>{d.getDate()}</strong>
 <span className="day-count" aria-hidden="true">{(q.data||[]).filter(t=>t.deadline===key).length||''}</span>
 {(q.data||[]).filter(t=>t.deadline===key).map(t=><button className="calendar-task" key={t.id} onClick={()=>setSelected(t)}>{t.title}</button>)}</div>})}</div></section>
 <section className="surface spaced mobile-agenda"><h2>Deadlines in this period</h2>
 {(()=>{const end=shift(start,count);const items=(q.data||[]).filter(t=>t.deadline&&t.deadline>=dateKey(start)&&t.deadline<dateKey(end)).sort((a,b)=>a.deadline!.localeCompare(b.deadline!));return items.length?items.map(t=><button key={t.id} className="task-mini calendar-link" onClick={()=>setSelected(t)}><strong>{t.title}</strong><span>{formatDate(t.deadline!)}</span></button>):<p className="muted">No deadlines in this period.</p>})()}</section>
 <section className="surface spaced"><h2>Overdue tasks</h2>{overdue.length?overdue.map(t=><button className="task-mini calendar-link" key={t.id} onClick={()=>setSelected(t)}><strong>{t.title}</strong><span>{formatDate(t.deadline!)}</span></button>):<p className="muted">No overdue tasks.</p>}</section>
 {selected&&<Dialog title={selected.title} onClose={()=>setSelected(null)}><div className="form-stack"><Badge>{selected.status}</Badge><p>{selected.description||'No description'}</p><p>{selected.assignee} · {selected.deadline?formatDate(selected.deadline):'No deadline'}</p>
 {selected.meeting_id&&<Link to={'/app/meetings/'+selected.meeting_id}>Open source meeting</Link>}<Link className="btn primary" to="/app/tasks">Manage tasks</Link></div></Dialog>}</>
}
export function AnalyticsPage(){
 const q=useQuery({queryKey:['analytics'],queryFn:()=>api<Analytics>('/analytics')})
 const a=q.data
 const activity=Object.entries(a?.activity||{}).sort(([x],[y])=>x.localeCompare(y)).map(([day,count])=>({day,count}))
 return <><PageHeading eyebrow="WORKSPACE INSIGHTS" title="Analytics" description="Understand meeting activity and task follow-through."/>
 {q.isLoading?<p>Loading analytics…</p>:q.isError?<p role="alert">{errorText(q.error)} <button onClick={()=>q.refetch()}>Retry</button></p>:a&&<>
 <div className="stats-strip">{[['Meetings',a.meetings],['Recording time',formatDuration(a.duration)],['Tasks',a.tasks],['Completion',a.tasks?Math.round(a.completed/a.tasks*100)+'%':'—']].map(([l,v])=><div className="stat" key={l}><div><span className="stat-label">{l}</span><strong>{v}</strong></div></div>)}</div>
 <section className="surface spaced"><h2>Meetings over time</h2><p className="section-description">Meeting creation activity by date.</p>{activity.length?<><div className="chart"><ResponsiveContainer width="100%" height={260}><BarChart data={activity}><CartesianGrid stroke="#E2E7DF" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="day"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="count" name="Meetings" fill="#73866C" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>
 <details><summary>View activity data</summary><table><thead><tr><th>Date</th><th>Meetings</th></tr></thead><tbody>{activity.map(x=><tr key={x.day}><td>{x.day}</td><td>{x.count}</td></tr>)}</tbody></table></details></>:<Empty title="No activity yet">Meeting activity will appear after you add a meeting.</Empty>}</section>
 <div className="report-grid"><section className="surface"><h2>Task completion</h2><p>Completed · {a.completed}</p><p>Pending · {a.pending}</p><progress value={a.completed} max={a.tasks||1}/></section>
 <section className="surface"><h2>Workload by assignee</h2>{Object.entries(a.workload).length?<ul>{Object.entries(a.workload).map(([n,c])=><li key={n}>{n} · {c}</li>)}</ul>:<p className="muted">No pending tasks.</p>}</section></div></>}</>
}
function ProfileForm(){
 const {user,login,notify}=useApp()
 const [name,setName]=useState(user?.name||''),[changing,setChanging]=useState(false)
 const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false)
 async function saveName(){setBusy(true);try{const u=await api<User>('/auth/profile',{method:'PATCH',body:json({name})});login(token()||'',u);notify('Profile saved')}catch(e){notify(errorText(e),'error')}finally{setBusy(false)}}
 async function change(){if(next!==confirm){notify('Passwords do not match','error');return}setBusy(true)
  try{const r=await api<{token:string;user:User}>('/auth/change-password',{method:'POST',body:json({current_password:current,new_password:next})});login(r.token,r.user);setChanging(false);setCurrent('');setNext('');setConfirm('');notify('Password updated')}catch(e){notify(errorText(e),'error')}finally{setBusy(false)}}
 return <section className="surface form-stack"><h2>Profile</h2>
 <form className="form-stack" onSubmit={e=>{e.preventDefault();void saveName()}}>
 <Field label="Name"><input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></Field>
 <Field label="Email"><input readOnly value={user?.email||''}/></Field>
 <div className="actions"><Button disabled={busy||name===user?.name} type="submit">Save profile</Button><Button type="button" variant="secondary" onClick={()=>setChanging(true)}>Change password</Button></div></form>
 {changing&&<Dialog title="Change password" onClose={()=>setChanging(false)}><form className="form-stack" onSubmit={e=>{e.preventDefault();void change()}}>
 <Field label="Current password"><input type="password" autoComplete="current-password" required value={current} onChange={e=>setCurrent(e.target.value)}/></Field>
 <Field label="New password"><input type="password" autoComplete="new-password" required minLength={10} value={next} onChange={e=>setNext(e.target.value)}/></Field>
 <Field label="Confirm new password"><input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></Field>
 <Button type="submit" disabled={busy}>Update password</Button></form></Dialog>}</section>
}
export function SettingsPage(){
 const q=useQuery({queryKey:['settings'],queryFn:()=>api<{preferences:Preferences;provider:string}>('/settings')})
 const {notify}=useApp(),qc=useQueryClient(),[draft,setDraft]=useState<Preferences|null>(null),[busy,setBusy]=useState(false)
 const p=draft||q.data?.preferences
 async function save(){if(!p)return;setBusy(true);try{await api('/settings',{method:'PATCH',body:json(p)});await qc.invalidateQueries({queryKey:['settings']});setDraft(null);notify('Preferences saved')}catch(e){notify(errorText(e),'error')}finally{setBusy(false)}}
 return <div className="settings-page"><PageHeading eyebrow="WORKSPACE SETTINGS" title="Settings" description="Manage your profile and meeting preferences."/>
 <ProfileForm/>
 {q.isLoading?<p>Loading preferences…</p>:q.isError?<p role="alert">{errorText(q.error)}</p>:p&&<section className="surface form-stack spaced"><h2>Preferences</h2>
 <Field label="Default language"><select value={p.default_language} onChange={e=>setDraft({...p,default_language:e.target.value})}>{[['auto','Detect automatically'],['en','English'],['ur','Urdu'],['hi','Hindi'],['es','Spanish'],['fr','French'],['ar','Arabic'],['de','German']].map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></Field>
 <Field label="Summary style"><select value={p.summary_style} onChange={e=>setDraft({...p,summary_style:e.target.value})}><option value="standard">Standard</option><option value="concise">Concise</option><option value="detailed">Detailed</option></select></Field>
 <label className="check-label"><input type="checkbox" checked={p.keep_audio} onChange={e=>setDraft({...p,keep_audio:e.target.checked})}/> Keep original audio after processing</label>
 <label className="check-label"><input type="checkbox" checked={p.notifications} onChange={e=>setDraft({...p,notifications:e.target.checked})}/> Show report-ready notifications</label>
 <div className="alert info">AI provider: {q.data?.provider}. Provider keys are configured on the server.</div>
 <Button disabled={!draft||busy} onClick={save}><Save size={16}/> Save preferences</Button></section>}</div>
}
