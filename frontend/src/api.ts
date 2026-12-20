export const token=()=>sessionStorage.getItem('meetflow-token')
export class ApiError extends Error { status:number; constructor(message:string,status:number){super(message);this.status=status} }
export async function api<T>(path:string,options:RequestInit={}):Promise<T>{
  const headers=new Headers(options.headers)
  if(token()) headers.set('Authorization','Bearer '+token())
  if(options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json')
  const res=await fetch('/api'+path,{...options,headers})
  if(!res.ok){let message='Something went wrong. Please try again.';try{const e=await res.json();message=typeof e.detail==='string'?e.detail:'Please check the fields and try again.'}catch{};throw new ApiError(message,res.status)}
  return res.json() as Promise<T>
}
export const json=(data:unknown)=>JSON.stringify(data)
export async function privateBlob(path:string):Promise<Blob>{
  const res=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token()}})
  if(!res.ok)throw new Error('The file is unavailable.')
  return res.blob()
}
export function uploadAudio(id:number,file:File,onProgress:(n:number)=>void,signal:AbortSignal):Promise<{job_id:number;meeting_id:number}>{
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest(),data=new FormData()
    data.append('meeting_id',String(id));data.append('file',file)
    xhr.open('POST','/api/recordings/upload');xhr.setRequestHeader('Authorization','Bearer '+token())
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100))}
    xhr.onload=()=>{try{const body=JSON.parse(xhr.responseText);if(xhr.status>=200&&xhr.status<300)resolve(body);else reject(new Error(body.detail||'Upload failed'))}catch{reject(new Error('Upload failed'))}}
    xhr.onerror=()=>reject(new Error('Network error during upload'))
    xhr.onabort=()=>reject(new Error('Upload canceled'))
    const abort=()=>xhr.abort()
    signal.addEventListener('abort',abort,{once:true})
    xhr.onloadend=()=>signal.removeEventListener('abort',abort)
    if(signal.aborted){reject(new Error('Upload canceled'));return}
    xhr.send(data)
  })
}
export const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong.'
export function formatDuration(s:number){if(!s)return '—';const m=Math.floor(s/60);return m>=60?`${Math.floor(m/60)}h ${m%60}m`:`${m}m ${Math.floor(s%60)}s`}
export function formatDate(s:string){return new Date(s.length===10?s+'T12:00:00':s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}
