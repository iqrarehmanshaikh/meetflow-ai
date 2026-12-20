import {createContext,useContext,useState,useEffect,type ReactNode} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {api,token} from './api'
import type {User} from './types'
type Toast={id:number;message:string;kind:'success'|'error'|'info'}
type Context={user:User|null;loading:boolean;login:(t:string,u:User)=>void;logout:()=>void;notify:(m:string,k?:Toast['kind'])=>void}
const C=createContext<Context>(null!)
export const useApp=()=>useContext(C)
export function AppProvider({children}:{children:ReactNode}){
 const [user,setUser]=useState<User|null>(null),[loading,setLoading]=useState(!!token()),[toasts,setToasts]=useState<Toast[]>([])
 const qc=useQueryClient()
 useEffect(()=>{if(token())api<User>('/auth/me').then(setUser).catch(()=>sessionStorage.removeItem('meetflow-token')).finally(()=>setLoading(false))},[])
 function notify(message:string,kind:Toast['kind']='success'){const id=Date.now()+Math.random();setToasts(t=>[...t,{id,message,kind}]);setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),4500)}
 function login(t:string,u:User){sessionStorage.setItem('meetflow-token',t);qc.clear();setUser(u)}
 function logout(){sessionStorage.removeItem('meetflow-token');setUser(null);qc.clear()}
 return <C.Provider value={{user,loading,login,logout,notify}}>{children}<div className="toasts" aria-live="polite">{toasts.map(t=><div key={t.id} className={'toast '+t.kind}>{t.message}<button aria-label="Dismiss notification" onClick={()=>setToasts(v=>v.filter(x=>x.id!==t.id))}>×</button></div>)}</div></C.Provider>
}
