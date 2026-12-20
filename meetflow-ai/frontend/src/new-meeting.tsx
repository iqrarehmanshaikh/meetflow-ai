import {useEffect,useRef,useState,type FormEvent} from 'react'
import {useNavigate,useSearchParams,useBlocker} from 'react-router-dom'
import {useQueryClient,useQuery} from '@tanstack/react-query'
import {Mic,Upload,Pause,Play,Square,FileAudio,AlertCircle,StopCircle,Monitor} from 'lucide-react'
import {api,json,errorText,uploadAudio} from './api'
import {useApp} from './context'
import {Button,Field,PageHeading,Dialog} from './components/ui'
import type {Meeting,Preferences} from './types'
type Mode='record'|'upload'|'tab'
type RecState='idle'|'recording'|'paused'|'uploading'
const kinds=['Team Meeting','Client Meeting','Project Discussion','Brainstorming','Interview','Other']
const languages=[['auto','Detect automatically'],['en','English'],['ur','Urdu'],['hi','Hindi'],['es','Spanish'],['fr','French'],['ar','Arabic'],['de','German']]
const clock=(s:number)=>`${Math.floor(s/60).toString().padStart(2,'0')}:${Math.floor(s%60).toString().padStart(2,'0')}`
export function NewMeeting(){
 const [params]=useSearchParams(),nav=useNavigate(),qc=useQueryClient(),{notify}=useApp()
 const [mode,setMode]=useState<Mode>(params.get('mode')==='upload'?'upload':'record')
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[kind,setKind]=useState(kinds[0]),[people,setPeople]=useState(''),[language,setLanguage]=useState('auto'),[notes,setNotes]=useState(''),[consent,setConsent]=useState(false)
 const [file,setFile]=useState<File|null>(null),[error,setError]=useState(''),[state,setState]=useState<RecState>('idle'),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[seconds,setSeconds]=useState(0),[level,setLevel]=useState(0),[drag,setDrag]=useState(false),[discard,setDiscard]=useState(false)
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),audioCtx=useRef<AudioContext|null>(null),abort=useRef<AbortController|null>(null),meetingId=useRef<number|null>(null),discarded=useRef(false)
 const elapsed=useRef(0),started=useRef(0),chunks=useRef<Blob[]>([]),recorded=useRef<File|null>(null)
 const [wave,setWave]=useState<number[]>(Array(24).fill(0))
 const [advanced,setAdvanced]=useState(false)
 const [includeMic,setIncludeMic]=useState(true)
 const captureStreams=useRef<MediaStream[]>([]),mixContext=useRef<AudioContext|null>(null)
 function releaseCapture(){captureStreams.current.forEach(s=>s.getTracks().forEach(t=>t.stop()));captureStreams.current=[];mixContext.current?.close().catch(()=>{});mixContext.current=null}
 const allowNav=useRef(false),loaded=useRef(false)
 const blocker=useBlocker(({currentLocation,nextLocation})=>!allowNav.current&&currentLocation.pathname!==nextLocation.pathname&&(state!=='idle'||busy||!!title))
 const prefs=useQuery({queryKey:['settings'],queryFn:()=>api<{preferences:Preferences}>('/settings')})
 const draftId=Number(params.get('draft'))||0
 const draftQuery=useQuery({queryKey:['meeting',draftId],queryFn:()=>api<Meeting>('/meetings/'+draftId),enabled:!!draftId})
 useEffect(()=>{
  if(loaded.current)return
  if(draftId&&draftQuery.data){const m=draftQuery.data;meetingId.current=m.id;setTitle(m.title);setDescription(m.description);setKind(m.kind);setPeople(m.participants.join(', '));setLanguage(m.language);setNotes(m.notes);setConsent(m.consent);loaded.current=true}
  else if(!draftId&&prefs.data){setLanguage(prefs.data.preferences.default_language||'auto');loaded.current=true}
 },[draftId,draftQuery.data,prefs.data])
 useEffect(()=>{if(state!=='recording')return;const timer=setInterval(()=>setSeconds((elapsed.current+performance.now()-started.current)/1000),200);return()=>clearInterval(timer)},[state])
 useEffect(()=>{const before=(e:BeforeUnloadEvent)=>{if(state!=='idle'||(title&&!meetingId.current)){e.preventDefault();e.returnValue=''}}
 window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before)},[state,title])
 useEffect(()=>()=>{discarded.current=true;abort.current?.abort();if(recorder.current?.state!=='inactive')recorder.current?.stop();stream.current?.getTracks().forEach(t=>t.stop());releaseCapture();audioCtx.current?.close().catch(()=>{})},[])
 function validateFile(f:File){if(!/\.(mp3|wav|m4a|webm)$/i.test(f.name)||!f.size||f.size>200*1024*1024){setError('Choose a nonempty MP3, WAV, M4A or WebM file under 200 MB.');return}setError('');setFile(f)}
 function validate(){if(!title.trim()){setError('Enter a meeting title.');return false}if(!consent){setError('Confirm participant consent before continuing.');return false}setError('');return true}
 async function create(){
  if(meetingId.current)return meetingId.current
  const m=await api<Meeting>('/meetings',{method:'POST',body:json({title:title.trim(),description,kind,participants:people.split(',').map(x=>x.trim()).filter(Boolean),language,notes,consent})})
  meetingId.current=m.id;qc.invalidateQueries({queryKey:['meetings']});return m.id
 }
 async function send(f:File,id:number){
  const controller=new AbortController();abort.current=controller;setState('uploading');setProgress(0);setError('')
  try{const r=await uploadAudio(id,f,setProgress,controller.signal);allowNav.current=true;qc.invalidateQueries();notify('Audio uploaded. Processing has started.');nav('/app/processing/'+r.job_id)}
  catch(e){setError(errorText(e));setState('idle')}
  finally{abort.current=null}
 }
 async function start(){
  if(!validate())return
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'||(mode==='tab'&&!navigator.mediaDevices.getDisplayMedia)){setError('Recording is unavailable in this browser. Use Chrome or Edge on localhost or HTTPS, or upload audio.');return}
  setBusy(true)
  try{
   let s:MediaStream
   if(mode==='tab'){
    const display=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});captureStreams.current.push(display)
    if(!display.getAudioTracks().length)throw new Error('No shared audio was provided. Choose the meeting tab and enable Share tab audio.')
    const remote=new MediaStream(display.getAudioTracks())
    if(includeMic){
     const mic=await navigator.mediaDevices.getUserMedia({audio:true});captureStreams.current.push(mic)
     const ctx=new AudioContext();mixContext.current=ctx
     const destination=ctx.createMediaStreamDestination();ctx.createMediaStreamSource(remote).connect(destination);ctx.createMediaStreamSource(mic).connect(destination)
     await ctx.resume();s=destination.stream
    }else{s=remote}
    display.getVideoTracks().forEach(t=>{t.onended=()=>{const r=recorder.current;if(r&&r.state!=='inactive')r.stop()}})
    if(!display.active||display.getAudioTracks()[0]?.readyState==='ended')throw new Error('Tab sharing ended before recording started. Try again.')
   }else{s=await navigator.mediaDevices.getUserMedia({audio:true})}
   stream.current=s
   const id=await create();await api('/recordings/start',{method:'POST',body:json({meeting_id:id})})
   const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(m=>MediaRecorder.isTypeSupported(m))
   const r=new MediaRecorder(s,mime?{mimeType:mime}:undefined);recorder.current=r;chunks.current=[];discarded.current=false
   r.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data)}
   r.onerror=()=>{setError('Recording failed. Check your audio sources and try again.');setState('idle');s.getTracks().forEach(t=>t.stop());releaseCapture()}
   r.onstop=async()=>{
    s.getTracks().forEach(t=>t.stop());releaseCapture();audioCtx.current?.close().catch(()=>{});audioCtx.current=null
    if(discarded.current){setState('idle');setSeconds(0);elapsed.current=0;return}
    const type=r.mimeType||'audio/webm',ext=type.includes('mp4')?'m4a':'webm'
    const f=new File(chunks.current,'meeting.'+ext,{type});recorded.current=f
    if(!f.size){setError('No audio was captured. Please record again.');setState('idle');return}
    try{await api('/recordings/stop',{method:'POST',body:json({meeting_id:id})})}catch(e){setError(errorText(e));setState('idle');return}
    await send(f,id)
   }
   try{
    const ctx=new AudioContext();audioCtx.current=ctx;const analyser=ctx.createAnalyser();analyser.fftSize=256
    ctx.createMediaStreamSource(s).connect(analyser);const data=new Uint8Array(analyser.frequencyBinCount)
    let last=0;const measure=(now:number)=>{if(ctx.state==='closed')return;if(now-last>100){analyser.getByteFrequencyData(data);setLevel(Math.min(100,data.reduce((a,b)=>a+b,0)/data.length*2));setWave(Array.from(data.slice(0,24)));last=now}requestAnimationFrame(measure)};requestAnimationFrame(measure)
   }catch{/* Recording still works without a level meter. */}
   elapsed.current=0;started.current=performance.now();setSeconds(0);r.start(1000);setState('recording')
  }catch(e){stream.current?.getTracks().forEach(t=>t.stop());releaseCapture();setError(e instanceof DOMException&&e.name==='NotAllowedError'?'Audio sharing or microphone permission was denied. Try again or upload audio.':errorText(e))}
  finally{setBusy(false)}
 }
 function pause(){const r=recorder.current;if(!r)return
  if(r.state==='recording'){elapsed.current+=performance.now()-started.current;r.pause();setState('paused')}
  else if(r.state==='paused'){started.current=performance.now();r.resume();setState('recording')}}
 function submit(e:FormEvent){e.preventDefault();if(!validate())return
  if(mode==='record'||mode==='tab'){void start();return}
  if(!file){setError('Choose an audio file first.');return}
  setBusy(true);void create().then(id=>send(file,id)).catch(e=>setError(errorText(e))).finally(()=>setBusy(false))
 }
 const locked=state!=='idle'||busy
 return <><PageHeading eyebrow="WORKSPACE" title="Capture a meeting" description="Record a microphone, capture a meeting tab, or upload audio."/>
 <form className="new-grid" onSubmit={submit}><section className="surface form-stack"><div className="section-intro"><span className="step-kicker">01 · DETAILS</span><h2>Meeting details</h2><p>Give this meeting a name and context.</p></div>
 <Field label="Meeting title"><input required maxLength={200} disabled={locked||!!meetingId.current} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Product planning"/></Field>
 <Field label="Description"><textarea maxLength={5000} disabled={locked||!!meetingId.current} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What is this meeting about?" rows={3}/></Field>
 <div className="field-grid"><Field label="Meeting type"><select disabled={locked||!!meetingId.current} value={kind} onChange={e=>setKind(e.target.value)}>{kinds.map(k=><option key={k}>{k}</option>)}</select></Field>
 <Field label="Language"><select disabled={locked||!!meetingId.current} value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field></div>
 <Field label="Participants" hint="Separate names with commas. Only explicitly assigned tasks will receive an owner."><input disabled={locked||!!meetingId.current} value={people} onChange={e=>setPeople(e.target.value)} placeholder="Add participant names"/></Field>
 <button className="disclosure" type="button" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>{advanced?'−':'+'} Optional notes</button>
 {advanced&&<Field label="Notes"><textarea rows={3} maxLength={5000} disabled={locked||!!meetingId.current} value={notes} onChange={e=>setNotes(e.target.value)}/></Field>}
 </section><section className="surface form-stack"><div className="section-intro"><span className="step-kicker">02 · AUDIO</span><h2>Audio source</h2><p>Choose how to add your recording.</p></div>
 <div className="segmented" style={{flexWrap:'wrap',maxWidth:'100%'}}>{(['record','tab','upload'] as Mode[]).map(m=><button type="button" key={m} disabled={locked} aria-pressed={mode===m} onClick={()=>{setMode(m);setError('')}}>{m==='record'?<Mic size={17}/>:m==='tab'?<Monitor size={17}/>:<Upload size={17}/>} {m==='record'?'Record mic':m==='tab'?'Meeting tab':'Upload audio'}</button>)}</div>
 {mode==='upload'?<div className={'dropzone '+(drag?'dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);if(!locked&&e.dataTransfer.files[0])validateFile(e.dataTransfer.files[0])}}>
 <FileAudio size={30}/><strong>{file?file.name:'Drop an audio file here'}</strong><span>MP3, WAV, M4A or WebM · up to 200 MB</span>
 <label className="btn secondary file-picker">Browse files<input type="file" accept=".mp3,.wav,.m4a,.webm" disabled={locked} onChange={e=>{if(e.target.files?.[0])validateFile(e.target.files[0])}}/></label>
 </div>:<div className={'record-panel '+(state==='recording'?'is-recording':'')}><span className="mic-orb">{mode==='tab'?<Monitor size={28}/>:<Mic size={28}/>}</span>
 {mode==='tab'&&<><p>Join your meeting in another browser tab. Start capture, select that tab and enable Share tab audio. Only audio is recorded.</p><label className="check-label"><input type="checkbox" checked={includeMic} disabled={locked} onChange={e=>setIncludeMic(e.target.checked)}/><span>Include my microphone</span></label></>}
 <strong>{state==='recording'?'Recording':state==='paused'?'Paused':'Ready to record'}</strong><span className="timer">{clock(seconds)}</span>
 <div className="live-wave" aria-hidden="true">{wave.map((v,i)=><i key={i} style={{height:(state==='recording'?Math.max(3,v/255*44):3)+'px'}}/>)}</div>
 <div className="level-track" role="meter" aria-label="Microphone volume" aria-valuenow={state==='recording'?Math.round(level):0} aria-valuemin={0} aria-valuemax={100}><i style={{width:(state==='recording'?level:0)+'%'}}/></div>
 {state==='recording'||state==='paused'?<div className="actions"><Button type="button" variant="secondary" onClick={pause}>{state==='recording'?<Pause size={16}/>:<Play size={16}/>} {state==='recording'?'Pause':'Resume'}</Button>
 <Button type="button" variant="danger" onClick={()=>recorder.current?.stop()}><Square size={15}/> Stop & upload</Button>
 <button type="button" className="text-link" onClick={()=>setDiscard(true)}>Discard</button></div>:<p>{mode==='tab'?'Your browser will ask which tab to share.':'Microphone access is requested when you start.'}</p>}</div>}
 <label className="check-label"><input type="checkbox" checked={consent} disabled={locked||!!meetingId.current} onChange={e=>setConsent(e.target.checked)}/><span>All participants have consented to recording and AI processing, including analysis by the configured AI providers, with automatic fallback if a quota is reached.</span></label>
 {error&&<div className="alert error" role="alert"><AlertCircle size={17}/>{error}</div>}
 {state==='uploading'?<div role="status" className="form-stack"><span>Uploading audio · {progress}%</span><progress value={progress} max={100}/><Button type="button" variant="secondary" onClick={()=>abort.current?.abort()}>Cancel upload</Button></div>:
 state==='idle'&&<>{recorded.current&&error&&<Button type="button" variant="secondary" onClick={()=>meetingId.current&&recorded.current&&send(recorded.current,meetingId.current)}>Retry recorded audio</Button>}
 <Button type="submit" disabled={busy}>{mode==='record'?<Mic size={17}/>:mode==='tab'?<Monitor size={17}/>:<Upload size={17}/>} {busy?'Preparing…':mode==='record'?'Start recording':mode==='tab'?'Capture meeting tab':'Upload & process'}</Button></>}
 </section></form>
 {blocker.state==='blocked'&&<Dialog title="Leave meeting capture?" onClose={()=>blocker.reset()}><p>Your unsaved changes or current recording may be lost.</p><div className="actions end"><Button variant="secondary" onClick={()=>blocker.reset()}>Stay here</Button><Button variant="danger" onClick={()=>{discarded.current=true;blocker.proceed()}}>Leave page</Button></div></Dialog>}
 {discard&&<Dialog title="Discard recording?" onClose={()=>setDiscard(false)}><p>The audio captured so far will be lost.</p><div className="actions end"><Button variant="secondary" onClick={()=>setDiscard(false)}>Keep recording</Button><Button variant="danger" onClick={()=>{discarded.current=true;recorder.current?.stop();setDiscard(false)}}><StopCircle size={16}/> Discard</Button></div></Dialog>}</>
}
