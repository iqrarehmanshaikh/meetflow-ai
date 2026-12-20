import {Link,Navigate,useNavigate,useSearchParams} from 'react-router-dom'
import {ArrowRight,AudioLines,FileText,CheckSquare,ShieldCheck,Mic,Eye,EyeOff,Check} from 'lucide-react'
import {useState} from 'react'
import {useForm} from 'react-hook-form'
import {z} from 'zod'
import {zodResolver} from '@hookform/resolvers/zod'
import {Brand,Button,Field,WaveArt} from './components/ui'
import {useApp} from './context'
import {api,errorText,json} from './api'
import type {User} from './types'

export function Landing(){
 const {user,loading}=useApp()
 if(loading)return <div className="loading">Loading workspace…</div>
 if(user)return <Navigate to="/app" replace/>
 return <div className="landing"><header className="landing-nav"><Link to="/" aria-label="MeetFlow AI home"><Brand/></Link><nav aria-label="Product navigation"><a href="#how-it-works">How it works</a><a href="#features">Features</a><Link to="/login">Sign in</Link><Link className="btn primary" to="/signup">Start free <ArrowRight size={16}/></Link></nav></header>
 <main><section className="landing-hero"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> MEETING WORKSPACE</div><h1>Turn every meeting into <em>meaningful action.</em></h1>
 <p>MeetFlow AI brings recordings, clear summaries and actionable tasks together in one thoughtful workspace.</p>
 <div className="actions"><Link className="btn primary large" to="/signup">Start free <ArrowRight size={18}/></Link><a className="btn secondary large" href="#how-it-works">See how it works</a></div>
 <div className="trust"><ShieldCheck size={17}/> Private workspace · You control your recordings</div></div>
 <div className="hero-visual" aria-label="Illustration of the meeting workflow"><div className="visual-ring ring-one"/><div className="visual-ring ring-two"/>
 <div className="preview-record"><div className="preview-label"><span className="record-dot"/> Meeting recording <span className="preview-time">02:48</span></div><WaveArt/></div>
 <div className="preview-report"><div className="preview-label"><span className="mini-icon"><FileText size={18}/></span><strong>Meeting summary</strong></div><div className="skeleton-line long"/><div className="skeleton-line"/><div className="preview-task"><CheckSquare size={18}/> Action items ready</div></div></div></section>
 <section id="how-it-works" className="landing-section"><div className="eyebrow">THE WORKFLOW</div><h2>From conversation to follow-through</h2>
 <div className="steps">{[[Mic,'Record or upload','Capture a meeting in your browser or upload an audio file.'],[AudioLines,'Transcribe and review','Whisper turns speech into a timestamped transcript.'],[CheckSquare,'Act on the details','Review summaries, decisions and tasks in your workspace.']].map(([Icon,title,desc],i)=>{const I=Icon as typeof Mic;return <div key={i}><span className="step-number">0{i+1}</span><I size={24}/><h3>{title as string}</h3><p>{desc as string}</p></div>})}</div></section>
 <section id="features" className="landing-section feature-band"><div className="eyebrow">YOUR WORKSPACE</div><h2>Everything you need after a meeting</h2><p>Search transcripts, edit reports, manage deadlines and keep track of meeting activity.</p><Link className="btn primary" to="/signup">Create an account <ArrowRight size={16}/></Link></section></main>
 <footer className="landing-footer"><Brand/><span>Turn Every Meeting Into Meaningful Action</span></footer></div>
}
const schema=z.object({name:z.string(),email:z.string().email('Enter a valid email'),password:z.string(),confirm:z.string()})
type FormData=z.infer<typeof schema>
export function Auth({mode}:{mode:'login'|'signup'|'forgot'|'reset'}){
 const {login,user}=useApp(),nav=useNavigate(),[params]=useSearchParams()
 const [visible,setVisible]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('')
 const {register,handleSubmit,formState:{errors,isSubmitting}}=useForm<FormData>({resolver:zodResolver(schema.extend({email:mode==='reset'?z.string():z.string().email('Enter a valid email')})),defaultValues:{name:'',email:'',password:'',confirm:''}})
 if(user)return <Navigate to="/app" replace/>
 const titles={login:'Welcome back',signup:'Create your workspace',forgot:'Reset your password',reset:'Choose a new password'}
 const descriptions={login:'Sign in to your MeetFlow AI workspace.',signup:'Keep your meetings and next steps in one place.',forgot:'Enter your account email to request a reset link.',reset:'Use at least 10 characters for your new password.'}
 const submit=handleSubmit(async d=>{
  setError('');setSuccess('')
  if(mode==='signup'&&d.name.trim().length<2){setError('Enter your full name.');return}
  if(mode!=='forgot'&&mode!=='login'&&d.password.length<10){setError('Use at least 10 characters.');return}
  if((mode==='signup'||mode==='reset')&&d.password!==d.confirm){setError('Passwords do not match.');return}
  try{
   if(mode==='forgot'){const r=await api<{message:string}>('/auth/forgot-password',{method:'POST',body:json({email:d.email})});setSuccess(r.message);return}
   if(mode==='reset'){await api('/auth/reset-password',{method:'POST',body:json({token:params.get('token'),password:d.password})});setSuccess('Password updated. You can sign in now.');return}
   const r=await api<{token:string;user:User}>('/auth/'+(mode==='signup'?'register':'login'),{method:'POST',body:json(d)})
   login(r.token,r.user);nav('/app')
  }catch(e){setError(errorText(e))}
 })
 return <div className="auth-page"><Link to="/" className="auth-brand"><Brand/></Link><main className="auth-card"><div className="eyebrow">MEETFLOW AI</div><h1>{titles[mode]}</h1><p>{descriptions[mode]}</p>
 <form onSubmit={submit} className="form-stack">
 {mode==='signup'&&<Field label="Full name"><input autoComplete="name" {...register('name')}/></Field>}
 {mode!=='reset'&&<Field label="Email address"><input type="email" autoComplete="email" {...register('email')}/>{errors.email&&<small className="error-text">{errors.email.message}</small>}</Field>}
 {mode!=='forgot'&&<><Field label="Password"><span className="password-wrap"><input type={visible?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'} {...register('password')}/><button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></Field>
 {(mode==='signup'||mode==='reset')&&<Field label="Confirm password"><input type="password" autoComplete="new-password" {...register('confirm')}/></Field>}</>}
 {mode==='login'&&<Link className="text-link" to="/forgot-password">Forgot password?</Link>}
 {error&&<div className="alert error" role="alert">{error}</div>}{success&&<div className="alert success" role="status"><Check size={17}/>{success}</div>}
 <Button disabled={isSubmitting} type="submit">{isSubmitting?'Please wait…':mode==='login'?'Sign in':mode==='signup'?'Create account':mode==='forgot'?'Request reset link':'Update password'} <ArrowRight size={16}/></Button>
 </form><div className="auth-footer">{mode==='login'?<>New to MeetFlow? <Link to="/signup">Create an account</Link></>:mode==='signup'?<>Already have an account? <Link to="/login">Sign in</Link></>:<Link to="/login">Back to sign in</Link>}</div></main></div>
}
