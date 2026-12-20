import {useEffect,useRef,type ReactNode,type ButtonHTMLAttributes} from 'react'
import {AudioLines,Inbox,X,AlertTriangle} from 'lucide-react'
import {useApp} from '../context'
export function Brand({compact=false}:{compact?:boolean}){
 return <span className="brand"><span className="brand-mark" aria-hidden="true"><AudioLines size={25} strokeWidth={2.2}/></span>{!compact&&<span>MeetFlow <b>AI</b></span>}</span>
}
export function Button({children,variant='primary',className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'secondary'|'ghost'|'danger'}){
 return <button className={`btn ${variant} ${className}`} {...props}>{children}</button>
}
export function Dialog({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current;d?.showModal();return()=>d?.close()},[])
 return <dialog ref={ref} className="dialog" onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}} aria-label={title}>
 <div className="dialog-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close dialog"><X size={19}/></button></div>{children}</dialog>
}
export function Confirm({title,children,onClose,onConfirm}:{title:string;children:ReactNode;onClose:()=>void;onConfirm:()=>Promise<void>}){
 const {notify}=useApp()
 return <Dialog title={title} onClose={onClose}><div className="confirm-copy"><AlertTriangle size={21}/><div>{children}</div></div>
 <div className="actions end"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={async()=>{try{await onConfirm();onClose()}catch(e){notify(e instanceof Error?e.message:'Action failed','error')}}}>Confirm</Button></div></Dialog>
}
export function Empty({icon, title,children,action}:{icon?:ReactNode;title:string;children:ReactNode;action?:ReactNode}){
 return <div className="empty"><span className="empty-icon">{icon||<Inbox size={24}/>}</span><h3>{title}</h3><p>{children}</p>{action}</div>
}
export function Badge({children}:{children:string}){
 const tone=['Completed','complete','Success'].includes(children)?'sage':['Blocked','failed','Urgent'].includes(children)?'rose':['In Progress','running','queued','High'].includes(children)?'lavender':'neutral'
 return <span className={'badge '+tone}><span aria-hidden="true" className="badge-dot"/>{children}</span>
}
export function WaveArt({small=false}:{small?:boolean}){
 const count=small?42:74
 return <svg className={'wave-art '+(small?'small':'')} viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">
 <path d="M0 90H600" stroke="currentColor" opacity=".2"/>
 {Array.from({length:count},(_,i)=>{const x=8+i*(584/(count-1));const envelope=Math.sin(Math.PI*i/(count-1))**.8;const h=5+envelope*(20+58*Math.abs(Math.sin(i*.28)*Math.cos(i*.11)));return <line key={i} x1={x} x2={x} y1={90-h} y2={90+h} stroke="currentColor" strokeWidth={small?5:3.5} strokeLinecap="round" opacity={.45+.55*envelope}/>})}
 </svg>
}
export function PageHeading({eyebrow,title,description,action}:{eyebrow?:string;title:string;description?:string;action?:ReactNode}){
 return <div className="page-heading"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{action}</div>
}
export function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}){
 return <label className="field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>
}
