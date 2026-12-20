import {NavLink,Outlet,useNavigate,useLocation} from 'react-router-dom'
import {LayoutDashboard,Plus,FolderOpen,ListChecks,CalendarDays,ChartNoAxesCombined,Settings,Menu,X,Search,Bell,LogOut,ChevronDown} from 'lucide-react'
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {api} from './api'
import {useApp} from './context'
import {Brand,Dialog,Button} from './components/ui'
const nav=[['/app','Overview',LayoutDashboard],['/app/new','New meeting',Plus],['/app/meetings','All meetings',FolderOpen],['/app/tasks','My tasks',ListChecks],['/app/calendar','Calendar',CalendarDays],['/app/analytics','Analytics',ChartNoAxesCombined],['/app/settings','Settings',Settings]] as const
export function Layout(){
 const {user,logout,notify}=useApp(),navigate=useNavigate(),loc=useLocation()
 const [mobile,setMobile]=useState(false),[menu,setMenu]=useState(false),[notices,setNotices]=useState(false),[search,setSearch]=useState('')
 const n=useQuery({queryKey:['notifications'],queryFn:()=>api<{id:number;message:string;read:boolean}[]>('/notifications'),refetchInterval:30000})
 const section=nav.find(([p])=>p===loc.pathname)?.[1]||(loc.pathname.includes('/meetings/')?'Meeting report':'Workspace')
 return <div className="app-shell"><aside className={'sidebar '+(mobile?'open':'')}><div className="sidebar-brand"><Brand/><button className="icon-btn mobile-only" onClick={()=>setMobile(false)} aria-label="Close navigation"><X/></button></div>
 <div className="nav-label">WORKSPACE</div><nav aria-label="Workspace navigation">{nav.map(([path,label,Icon])=><NavLink key={path} to={path} end={path==='/app'} onClick={()=>setMobile(false)} className={({isActive})=>'nav-item '+(isActive?'active':'')}><Icon size={19}/><span>{label}</span></NavLink>)}</nav>
 <div className="sidebar-bottom"><div className="workspace-mark"><span className="avatar">{user?.name.slice(0,1).toUpperCase()}</span><div><strong>{user?.name}</strong><small>Personal workspace</small></div></div></div></aside>
 {mobile&&<button className="scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
 <div className="workspace"><header className="topbar"><div className="crumb"><button className="icon-btn mobile-only" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu/></button><span>Workspace</span><span className="slash">/</span><strong>{section}</strong></div>
 <div className="top-actions"><form className="search-box" onSubmit={e=>{e.preventDefault();navigate('/app/meetings?q='+encodeURIComponent(search));setSearch('')}}><Search size={17}/><input aria-label="Search meetings" placeholder="Search meetings" value={search} onChange={e=>setSearch(e.target.value)}/><button className="sr-only">Search</button></form>
 <button className="icon-btn notification-btn" onClick={()=>setNotices(true)} aria-label="Notifications"><Bell size={19}/>{n.data?.some(x=>!x.read)&&<i/>}</button>
 <div className="profile-wrap"><button className="profile-btn" onClick={()=>setMenu(!menu)} aria-expanded={menu}><span className="avatar">{user?.name.slice(0,1).toUpperCase()}</span><ChevronDown size={15}/><span className="sr-only">Profile menu</span></button>
 {menu&&<div className="popover"><button onClick={()=>{navigate('/app/settings');setMenu(false)}}><Settings size={16}/> Settings</button><button onClick={()=>{logout();navigate('/');notify('Signed out','info')}}><LogOut size={16}/> Sign out</button></div>}</div></div></header>
 <main className="content"><Outlet/></main></div>
 {notices&&<Dialog title="Notifications" onClose={()=>setNotices(false)}>{n.data?.length?<><ul className="plain-list">{n.data.map(x=><li key={x.id}>{x.message}</li>)}</ul><Button variant="secondary" onClick={async()=>{await api('/notifications/read',{method:'POST'});n.refetch();setNotices(false)}}>Mark all as read</Button></>:<p>No notifications yet.</p>}</Dialog>}
 </div>
}
