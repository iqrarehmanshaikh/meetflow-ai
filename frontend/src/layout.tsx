import {NavLink,Outlet,useNavigate,useLocation} from 'react-router-dom'
import {LayoutDashboard,AudioLines,History,ListChecks,CalendarDays,ChartNoAxesCombined,Settings,Menu,X,Search,Bell,LogOut,ChevronDown} from 'lucide-react'
import {useState,useEffect,useRef} from 'react'
import {motion,useReducedMotion} from 'framer-motion'
import {useQuery} from '@tanstack/react-query'
import {api} from './api'
import {useApp} from './context'
import {Brand,Dialog,Button} from './components/ui'
const groups=[
 {label:'Workspace',items:[['/app','Dashboard',LayoutDashboard],['/app/new','Workspace',AudioLines],['/app/meetings','History',History]]},
 {label:'Manage',items:[['/app/tasks','Tasks',ListChecks],['/app/calendar','Calendar',CalendarDays],['/app/analytics','Analytics',ChartNoAxesCombined],['/app/settings','Settings',Settings]]}
] as const
export function Layout(){
 const {user,logout,notify}=useApp(),navigate=useNavigate(),loc=useLocation(),reduced=useReducedMotion()
 const [mobile,setMobile]=useState(false),[menu,setMenu]=useState(false),[notices,setNotices]=useState(false),[search,setSearch]=useState('')
 const menuButton=useRef<HTMLButtonElement>(null),sidebarRef=useRef<HTMLElement>(null)
 useEffect(()=>{if(!mobile&&!menu)return
 const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(mobile){setMobile(false);menuButton.current?.focus()}setMenu(false)}}
 document.addEventListener('keydown',onKey)
 if(mobile)sidebarRef.current?.querySelector<HTMLButtonElement>('[aria-label="Close navigation"]')?.focus()
 return()=>document.removeEventListener('keydown',onKey)},[mobile,menu])
 const n=useQuery({queryKey:['notifications'],queryFn:()=>api<{id:number;message:string;read:boolean}[]>('/notifications'),refetchInterval:30000})
 const section=groups.flatMap(g=>g.items as readonly (readonly [string,string,typeof LayoutDashboard])[]).find(([p])=>p===loc.pathname)?.[1]||(loc.pathname.includes('/processing/')?'Processing':'Meeting report')
 return <div className="app-shell">
 <aside ref={sidebarRef} className={'sidebar '+(mobile?'open':'')}>
 <div className="sidebar-brand"><NavLink to="/app" onClick={()=>setMobile(false)} aria-label="MeetFlow AI dashboard"><Brand/></NavLink><button className="icon-btn mobile-only" onClick={()=>setMobile(false)} aria-label="Close navigation"><X size={20}/></button></div>
 <div className="sidebar-divider"/>
 <nav aria-label="Workspace navigation">{groups.map(g=><div className="nav-group" key={g.label}><div className="nav-label">{g.label}</div>{g.items.map(([path,label,Icon])=><NavLink key={path} to={path} end onClick={()=>setMobile(false)} className={({isActive})=>'nav-item '+(isActive||(path==='/app/meetings'&&loc.pathname.startsWith('/app/meetings/'))?'active':'')}><Icon size={19} strokeWidth={1.8}/><span>{label}</span></NavLink>)}</div>)}</nav>
 <div className="sidebar-bottom"><div className="workspace-mark"><span className="avatar">{user?.name.slice(0,1).toUpperCase()}</span><div><strong>{user?.name}</strong><small>Personal workspace</small></div></div></div>
 </aside>
 {mobile&&<button className="scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
 <div className="workspace"><header className="topbar"><div className="crumb"><button ref={menuButton} className="icon-btn mobile-only" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu size={21}/></button><span>MeetFlow</span><span className="slash">/</span><strong>{section}</strong></div>
 <div className="top-actions"><form className="search-box" onSubmit={e=>{e.preventDefault();navigate('/app/meetings?q='+encodeURIComponent(search));setSearch('')}}><Search size={17}/><input aria-label="Search meetings" placeholder="Search history" value={search} onChange={e=>setSearch(e.target.value)}/><button className="sr-only">Search</button></form>
 <button className="icon-btn notification-btn" onClick={()=>setNotices(true)} aria-label="Notifications"><Bell size={19}/>{n.data?.some(x=>!x.read)&&<i/>}</button>
 <div className="profile-wrap"><button className="profile-btn" onClick={()=>setMenu(!menu)} aria-expanded={menu} aria-label="Profile menu"><span className="avatar">{user?.name.slice(0,1).toUpperCase()}</span><ChevronDown size={15}/></button>
 {menu&&<div className="popover"><button onClick={()=>{navigate('/app/settings');setMenu(false)}}><Settings size={16}/> Settings</button><button onClick={()=>{logout();navigate('/');notify('Signed out','info')}}><LogOut size={16}/> Sign out</button></div>}</div></div></header>
 <motion.main className="content" key={loc.pathname} initial={reduced?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{duration:.26,ease:[.22,1,.36,1]}}><Outlet/></motion.main></div>
 {notices&&<Dialog title="Notifications" onClose={()=>setNotices(false)}>{n.data?.length?<><ul className="plain-list">{n.data.map(x=><li key={x.id}>{x.message}</li>)}</ul><Button variant="secondary" onClick={async()=>{await api('/notifications/read',{method:'POST'});n.refetch();setNotices(false)}}>Mark all as read</Button></>:<p>No notifications yet.</p>}</Dialog>}
 </div>
}
