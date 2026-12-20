import {useState,type ReactNode} from 'react'
import {Link} from 'react-router-dom'
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,useDraggable,useDroppable,type DragEndEvent} from '@dnd-kit/core'
import {useQueryClient} from '@tanstack/react-query'
import {Plus,LayoutGrid,List,Search,GripVertical,Pencil,Trash2} from 'lucide-react'
import {useTasks,useMeetings} from './dashboard'
import {api,json,errorText,formatDate} from './api'
import {useApp} from './context'
import {Badge,Button,Confirm,Dialog,Empty,Field,PageHeading} from './components/ui'
import type {Task,TaskStatus,Priority} from './types'
const statuses:TaskStatus[]=['To Do','In Progress','Completed','Blocked']
const priorities:Priority[]=['Low','Medium','High','Urgent']
type Draft=Omit<Task,'id'|'created_at'>
const blank:Draft={title:'',description:'',assignee:'Unassigned',deadline:null,priority:'Medium',status:'To Do',meeting_id:null,needs_review:false}
function Draggable({id,children}:{id:number;children:ReactNode}){
 const {attributes,listeners,setNodeRef,transform,isDragging}=useDraggable({id})
 return <div ref={setNodeRef} className={'drag-card '+(isDragging?'dragging-card':'')} style={transform?{transform:`translate(${transform.x}px,${transform.y}px)`,zIndex:5}:undefined}>
 <button className="drag-handle" {...attributes} {...listeners} aria-label="Drag task to another status"><GripVertical size={16}/></button>{children}</div>
}
function Column({status,children,count}:{status:TaskStatus;children:ReactNode;count:number}){
 const {setNodeRef,isOver}=useDroppable({id:status})
 return <section ref={setNodeRef} className={'kanban-column '+(isOver?'drop-over':'')}><h3>{status} <span>{count}</span></h3>{children}</section>
}
export function Tasks(){
 const q=useTasks(),ms=useMeetings(),qc=useQueryClient(),{notify}=useApp()
 const [view,setView]=useState<'board'|'list'>('board'),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('newest')
 const [editing,setEditing]=useState<number|null|undefined>(undefined),[draft,setDraftRaw]=useState<Draft>(blank),[dirty,setDirty]=useState(false),[deleting,setDeleting]=useState<Task|null>(null),[busy,setBusy]=useState(false)
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(KeyboardSensor))
 const list=(q.data||[]).filter(t=>(t.title+' '+t.assignee).toLowerCase().includes(search.toLowerCase())&&(filter==='all'||t.status===filter)).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):sort==='deadline'?(a.deadline||'9999').localeCompare(b.deadline||'9999'):b.id-a.id)
 const completed=(q.data||[]).filter(t=>t.status==='Completed').length
 function refresh(){qc.invalidateQueries({queryKey:['tasks']});qc.invalidateQueries({queryKey:['analytics']});qc.invalidateQueries({queryKey:['meetings']})}
 function setDraft(d:Draft){setDraftRaw(d);setDirty(true)}
 function open(t?:Task){setDraftRaw(t?{...t}: {...blank});setDirty(false);setEditing(t?.id??null)}
 async function save(){if(!draft.title.trim()){notify('Enter a task title','error');return}setBusy(true)
  try{await api(editing===null?'/tasks':'/tasks/'+editing,{method:editing===null?'POST':'PATCH',body:json(draft)});refresh();setEditing(undefined);notify('Task saved')}catch(e){notify(errorText(e),'error')}finally{setBusy(false)}}
 async function dragEnd(e:DragEndEvent){if(!e.over||!statuses.includes(e.over.id as TaskStatus))return
  try{await api('/tasks/'+e.active.id,{method:'PATCH',body:json({status:e.over.id})});refresh();notify('Task status updated')}catch(err){notify(errorText(err),'error')}}
 function card(t:Task){return <><button className="task-title" onClick={()=>open(t)}>{t.title}</button><div className="task-meta"><Badge>{t.priority}</Badge>{t.needs_review&&<span className="review-tag">Needs review</span>}</div><small>{t.assignee} · {t.deadline?formatDate(t.deadline):'No deadline'}</small></>}
 return <><PageHeading eyebrow="FOLLOW THROUGH" title="My tasks" description="Review and manage work from your meetings." action={<Button onClick={()=>open()}><Plus size={17}/> New task</Button>}/>
 {q.data&&<section className="task-progress-strip" aria-label="Task completion"><div><strong>Task progress</strong><span>{completed} of {q.data.length} completed</span></div><progress aria-label="Completed tasks" value={completed} max={q.data.length||1}/></section>}
 <div className="filter-bar"><label className="search-box"><Search size={16}/><input placeholder="Search tasks" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <select aria-label="Filter status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select>
 <select aria-label="Sort tasks" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="title">Title</option><option value="deadline">Deadline</option></select>
 <div className="segmented"><button aria-pressed={view==='board'} onClick={()=>setView('board')}><LayoutGrid size={16}/> Board</button><button aria-pressed={view==='list'} onClick={()=>setView('list')}><List size={16}/> List</button></div></div>
 {q.isLoading?<p>Loading tasks…</p>:q.isError?<p role="alert">{errorText(q.error)} <button onClick={()=>q.refetch()}>Retry</button></p>:view==='board'?
 <DndContext sensors={sensors} onDragEnd={dragEnd}><div className="kanban">{statuses.map(s=><Column key={s} status={s} count={list.filter(t=>t.status===s).length}>{list.filter(t=>t.status===s).map(t=><Draggable key={t.id} id={t.id}><div className="task-card">{card(t)}</div></Draggable>)}{!list.some(t=>t.status===s)&&<p className="column-empty">No tasks</p>}</Column>)}</div></DndContext>:
 <section className="surface">{list.length?list.map(t=><div className="task-list-row" key={t.id}><div>{card(t)}</div><Badge>{t.status}</Badge><Button variant="ghost" onClick={()=>open(t)}><Pencil size={16}/> Edit</Button></div>):<Empty title="No tasks found">Create a task or change your filters.</Empty>}</section>}
 {editing!==undefined&&<Dialog title={editing===null?'New task':'Edit task'} dirty={dirty} onClose={()=>setEditing(undefined)}><form className="form-stack" onSubmit={e=>{e.preventDefault();void save()}}>
 <Field label="Title"><input required maxLength={200} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></Field>
 <Field label="Description"><textarea rows={3} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></Field>
 <Field label="Assignee"><input value={draft.assignee} maxLength={120} onChange={e=>setDraft({...draft,assignee:e.target.value})}/></Field>
 <div className="field-grid"><Field label="Deadline"><input type="date" value={draft.deadline||''} onChange={e=>setDraft({...draft,deadline:e.target.value||null})}/></Field>
 <Field label="Priority"><select value={draft.priority} onChange={e=>setDraft({...draft,priority:e.target.value as Priority})}>{priorities.map(p=><option key={p}>{p}</option>)}</select></Field></div>
 <Field label="Status"><select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as TaskStatus})}>{statuses.map(s=><option key={s}>{s}</option>)}</select></Field>
 {editing===null&&<Field label="Source meeting"><select value={draft.meeting_id||''} onChange={e=>setDraft({...draft,meeting_id:Number(e.target.value)||null})}><option value="">No meeting</option>{ms.data?.map(m=><option value={m.id} key={m.id}>{m.title}</option>)}</select></Field>}
 <label className="check-label"><input type="checkbox" checked={draft.needs_review} onChange={e=>setDraft({...draft,needs_review:e.target.checked})}/> Needs review</label>
 <div className="actions end">{editing!==null&&<Button type="button" variant="danger" onClick={()=>{const t=q.data?.find(t=>t.id===editing);if(t)setDeleting(t)}}><Trash2 size={16}/> Delete</Button>}<Button type="submit" disabled={busy}>Save task</Button></div></form></Dialog>}
 {deleting&&<Confirm title="Delete task?" onClose={()=>setDeleting(null)} onConfirm={async()=>{await api('/tasks/'+deleting.id,{method:'DELETE'});setEditing(undefined);refresh();notify('Task deleted')}}>“{deleting.title}” will be permanently deleted.</Confirm>}</>
}
