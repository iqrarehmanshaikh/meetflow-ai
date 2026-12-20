import {useMemo,useState} from 'react'
import type {Analytics} from './types'

/** An illustration of the recording-to-action workflow. */
export function WorkflowIllustration(){
 const wave=Array.from({length:39},(_,i)=>{
  const envelope=Math.sin(Math.PI*i/38)
  return 5+envelope*(11+17*Math.abs(Math.sin(i*.53)*Math.cos(i*.19)))
 })
 return <div className="workflow-art" aria-hidden="true"><svg viewBox="0 0 420 230" role="presentation">
  <g fill="none" stroke="#73866C" strokeWidth="1" opacity=".32">
   {[0,1,2,3,4].map(i=><ellipse key={i} cx="219" cy="116" rx={96+i*21} ry={43+i*13} transform="rotate(-13 219 116)"/>)}
  </g>
  <path d="M61 154 C95 154 88 107 128 107 M281 111 C320 111 318 65 352 65" fill="none" stroke="#73866C" strokeWidth="1.5" strokeDasharray="4 5"/>
  <g transform="rotate(-8 196 112)" className="art-main">
   <rect x="91" y="49" width="222" height="128" rx="15" fill="#354B3D" opacity=".14" transform="translate(3 6)"/>
   <rect x="91" y="49" width="222" height="128" rx="15" fill="#FFFFFF" stroke="#A7B6A1"/>
   <circle cx="111" cy="69" r="4" fill="#73866C"/><path d="M121 69h55" stroke="#68746A" strokeWidth="3" strokeLinecap="round"/>
   <path d="M106 120h191" stroke="#D0DCCB"/>
   {wave.map((h,i)=><line key={i} x1={109+i*4.8} x2={109+i*4.8} y1={120-h} y2={120+h} stroke="#73866C" strokeWidth="2.6" strokeLinecap="round"/>)}
   <path d="M110 160h63" stroke="#D0DCCB" strokeWidth="4" strokeLinecap="round"/>
  </g>
  <g transform="rotate(8 325 164)" className="art-detail">
   <rect x="271" y="137" width="128" height="54" rx="12" fill="#354B3D" opacity=".12" transform="translate(2 4)"/>
   <rect x="271" y="137" width="128" height="54" rx="12" fill="#FFFFFF" stroke="#A7B6A1"/>
   <rect x="282" y="150" width="25" height="25" rx="7" fill="#D0DCCB"/>
   <path d="m288 162 5 5 9-10" stroke="#354B3D" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M316 158h65m-65 10h42" stroke="#73866C" strokeWidth="3" strokeLinecap="round"/>
  </g>
  <g transform="rotate(-10 65 163)"><rect x="29" y="143" width="60" height="42" rx="10" fill="#354B3D"/>
   <path d="M46 155h24m-24 8h18m-18 8h12" stroke="#D0DCCB" strokeWidth="2.5" strokeLinecap="round"/></g>
 </svg></div>
}

function key(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function ActivityChart({activity}:{activity:Analytics['activity']}){
 const [range,setRange]=useState<7|30>(7)
 const days=useMemo(()=>Array.from({length:range},(_,i)=>{
  const date=new Date();date.setDate(date.getDate()-(range-1-i))
  return {date,key:key(date),count:activity[key(date)]||0}
 }),[activity,range])
 const max=Math.max(1,...days.map(d=>d.count)),total=days.reduce((n,d)=>n+d.count,0)
 return <section className="surface activity-panel" aria-label="Meeting activity">
  <div className="section-head"><div><h2>Meeting activity</h2><p className="section-description">Meetings created over time.</p></div>
   <div className="range-switch" role="group" aria-label="Activity period">{([7,30] as const).map(n=><button key={n} type="button" aria-pressed={range===n} onClick={()=>setRange(n)}>{n} days</button>)}</div></div>
  <div className="chart-summary"><strong>{total}</strong><span>meetings in the last {range} days</span></div>
  {total===0?<p className="chart-empty">No meetings in this period.</p>:<div className="activity-chart" aria-label={`${total} meetings in the last ${range} days`}>
   <div className="chart-grid" aria-hidden="true"><i/><i/><i/></div>
   <div className={'chart-bars '+(range===30?'dense':'')}>{days.map((d,i)=><div className="chart-column" key={d.key}>
    <div className="bar-space"><span className="activity-bar" tabIndex={d.count?0:undefined} role="img"
     aria-label={`${d.date.toLocaleDateString()}: ${d.count} meetings`} title={`${d.date.toLocaleDateString()}: ${d.count} meetings`}
     style={{height:`${d.count/max*100}%`}}/></div>
    <span className="chart-day">{range===7?d.date.toLocaleDateString(undefined,{weekday:'short'}):i%7===0||i===range-1?d.date.getDate():''}</span>
   </div>)}</div>
  </div>}
  <details className="chart-data"><summary>View activity data</summary><table><thead><tr><th>Date</th><th>Meetings</th></tr></thead><tbody>{days.map(d=><tr key={d.key}><td>{d.key}</td><td>{d.count}</td></tr>)}</tbody></table></details>
 </section>
}
