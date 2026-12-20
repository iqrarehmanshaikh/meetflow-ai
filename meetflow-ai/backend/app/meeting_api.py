from pathlib import Path
import secrets,io,json
from fastapi import APIRouter,Depends,HTTPException,UploadFile,File,Form
from fastapi.responses import FileResponse,StreamingResponse,JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from .database import get_db
from .models import *
from .schemas import MeetingIn
from .security import current_user
from .common import owned_meeting,meeting_view
from .config import settings
from .workflow import enqueue,initial_stages
from .link_import import download_recording
from .live_meetings import meeting_platform,create_bot,leave_bot
from urllib.parse import urlsplit
import httpx
router=APIRouter(prefix="/api")

@router.post("/meetings",status_code=201)
def create(data:MeetingIn,user:User=Depends(current_user),db:Session=Depends(get_db)):
    if not data.consent: raise HTTPException(422,"Confirm recording and processing consent first")
    if not data.title.strip(): raise HTTPException(422,"Enter a meeting title")
    m=Meeting(user_id=user.id,**data.model_dump(exclude={"participants"}))
    db.add(m); db.flush()
    for n in dict.fromkeys(n.strip()[:120] for n in data.participants if n.strip()):
        db.add(Participant(meeting_id=m.id,name=n))
    db.commit(); return meeting_view(db,m)

@router.get("/meetings")
def list_meetings(user:User=Depends(current_user),db:Session=Depends(get_db)):
    return [meeting_view(db,m) for m in db.scalars(select(Meeting).where(Meeting.user_id==user.id).order_by(Meeting.created_at.desc()))]

@router.get("/meetings/{mid}")
def get_meeting(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    return meeting_view(db,owned_meeting(db,user.id,mid),True)

@router.delete("/meetings/{mid}")
def remove(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,mid)
    job=db.scalar(select(Job).where(Job.meeting_id==mid))
    if job and job.status in ("queued","running"): raise HTTPException(409,"Wait for processing to finish before deleting")
    rec=db.scalar(select(Recording).where(Recording.meeting_id==mid))
    paths=[Path(rec.path),Path(rec.path).with_suffix(".normalized.wav")] if rec and rec.path else []
    db.delete(m); db.commit()
    for p in paths: p.unlink(missing_ok=True)
    return {"message":"Meeting deleted"}

def sniff(head,ext):
    return ((ext==".wav" and head[:4]==b"RIFF" and head[8:12]==b"WAVE") or
      (ext==".mp3" and (head[:3]==b"ID3" or (len(head)>1 and head[0]==255 and head[1]&224==224))) or
      (ext==".m4a" and head[4:8]==b"ftyp") or (ext==".webm" and head[:4]==bytes.fromhex("1a45dfa3")))

@router.post("/recordings/upload",status_code=201)
async def upload(meeting_id:int=Form(...),file:UploadFile=File(...),user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,meeting_id)
    if not m.consent: raise HTTPException(400,"Consent is required")
    if db.scalar(select(Recording).where(Recording.meeting_id==m.id)): raise HTTPException(409,"Recording already exists")
    ext=Path(file.filename or "").suffix.lower()
    head=await file.read(32)
    if not sniff(head,ext): raise HTTPException(415,"Choose a valid MP3, WAV, M4A or WebM audio file")
    mime={".mp3":"audio/mpeg",".wav":"audio/wav",".m4a":"audio/mp4",".webm":"audio/webm"}[ext]
    path=settings.storage_dir/(secrets.token_hex(24)+ext)
    size=0
    try:
        with path.open("xb") as out:
            chunk=head
            while chunk:
                size+=len(chunk)
                if size>settings.max_audio_mb*1024*1024: raise HTTPException(413,"Audio exceeds the upload limit")
                out.write(chunk); chunk=await file.read(1024*1024)
        db.add(Recording(meeting_id=m.id,path=str(path.resolve()),mime=mime,size=size))
        job=Job(meeting_id=m.id,status="queued",stages=initial_stages(),checkpoint={})
        db.add(job); db.commit(); jid=job.id
    except Exception:
        db.rollback(); path.unlink(missing_ok=True); raise
    finally: await file.close()
    enqueue(jid)
    return {"job_id":jid,"meeting_id":m.id}

class RecordingControl(__import__("pydantic").BaseModel):
    meeting_id:int

class LinkImport(RecordingControl):
    url:str = __import__("pydantic").Field(min_length=1,max_length=4000)

@router.get("/recordings/live-config")
def live_config(user:User=Depends(current_user)):
    return {"available":bool(settings.recall_api_key),"provider":"Recall.ai"}

@router.post("/recordings/join-meeting",status_code=201)
def join_meeting(data:LinkImport,user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,data.meeting_id)
    if not m.consent: raise HTTPException(400,"Consent is required")
    if not meeting_platform(data.url): raise HTTPException(422,"Use a Google Meet, Zoom or Teams invitation.")
    if db.scalar(select(Job).where(Job.meeting_id==m.id)) or db.scalar(select(Recording).where(Recording.meeting_id==m.id)):
        raise HTTPException(409,"This meeting already has a capture")
    try: bot_id=create_bot(data.url.strip())
    except ValueError as exc: raise HTTPException(422,str(exc)) from exc
    try:
        stages=initial_stages(); stages['Audio processing']='active'
        job=Job(meeting_id=m.id,status="queued",stages=stages,checkpoint={'live_bot_id':bot_id,'live_status':'joining'})
        db.add(job); db.commit(); jid=job.id
    except Exception:
        db.rollback()
        try: leave_bot(bot_id)
        except ValueError: pass
        raise
    enqueue(jid)
    return {"job_id":jid,"meeting_id":m.id}

@router.post("/processing/{jid}/stop-live")
def stop_live(jid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    job=db.scalar(select(Job).join(Meeting,Job.meeting_id==Meeting.id).where(Job.id==jid,Meeting.user_id==user.id))
    bot_id=(job.checkpoint or {}).get('live_bot_id') if job else None
    if not bot_id or job.status not in ('queued','running') or db.scalar(select(Recording).where(Recording.meeting_id==job.meeting_id)):
        raise HTTPException(409,"No active live capture to stop")
    try: leave_bot(bot_id)
    except ValueError as exc: raise HTTPException(422,str(exc)) from exc
    job.status='failed'; job.error='Live capture was stopped.'
    job.stages={k:('failed' if v=='active' else v) for k,v in job.stages.items()}
    db.commit(); return {"status":"stopped"}

@router.post("/recordings/import-link",status_code=201)
def import_link(data:LinkImport,user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,data.meeting_id)
    if not m.consent: raise HTTPException(400,"Consent is required")
    if db.scalar(select(Recording).where(Recording.meeting_id==m.id)):
        raise HTTPException(409,"Recording already exists")
    try:
        host=(urlsplit(data.url.strip()).hostname or '').lower()
        if host in ('meet.google.com','teams.microsoft.com','teams.live.com','zoom.us') or host.endswith('.zoom.us'):
            raise ValueError('Live meeting invitations cannot provide audio. Paste a public recording file link or upload the recording.')
        path=settings.storage_dir/(secrets.token_hex(24)+'.media')
        size,mime=download_recording(data.url,path,settings.max_audio_mb*1024*1024)
        db.add(Recording(meeting_id=m.id,path=str(path.resolve()),mime=mime,size=size))
        job=Job(meeting_id=m.id,status="queued",stages=initial_stages(),checkpoint={})
        db.add(job); db.commit(); jid=job.id
    except (ValueError,httpx.HTTPError,OSError) as exc:
        db.rollback()
        if 'path' in locals(): path.unlink(missing_ok=True)
        detail=str(exc) if isinstance(exc,ValueError) else 'Could not download the recording. Check the link and sharing permissions.'
        raise HTTPException(422,detail) from exc
    except Exception:
        db.rollback()
        if 'path' in locals(): path.unlink(missing_ok=True)
        raise
    enqueue(jid)
    return {"job_id":jid,"meeting_id":m.id}

@router.post("/recordings/start")
def start(data:RecordingControl,user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,data.meeting_id)
    if not m.consent: raise HTTPException(400,"Consent required")
    return {"meeting_id":m.id,"mode":"browser"}

@router.post("/recordings/stop")
def stop(data:RecordingControl,user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,data.meeting_id)
    return {"meeting_id":m.id,"next":"upload"}

@router.get("/meetings/{mid}/audio")
def audio(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    owned_meeting(db,user.id,mid)
    rec=db.scalar(select(Recording).where(Recording.meeting_id==mid))
    if not rec or not rec.path or not Path(rec.path).is_file(): raise HTTPException(404,"Audio unavailable")
    return FileResponse(rec.path,media_type=rec.mime)

@router.get("/processing/{jid}")
def processing(jid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    job=db.scalar(select(Job).join(Meeting,Job.meeting_id==Meeting.id).where(Job.id==jid,Meeting.user_id==user.id))
    if not job: raise HTTPException(404,"Processing job not found")
    return {"id":job.id,"meeting_id":job.meeting_id,"status":job.status,"stages":job.stages,"error":job.error, "transcription_progress":(job.checkpoint or {}).get("transcription_progress"), "live_status":(job.checkpoint or {}).get("live_status")}

@router.post("/processing/{jid}/retry")
def retry(jid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    job=db.scalar(select(Job).join(Meeting,Job.meeting_id==Meeting.id).where(Job.id==jid,Meeting.user_id==user.id))
    if not job: raise HTTPException(404,"Processing job not found")
    if job.status!="failed": raise HTTPException(409,"Only failed jobs can be retried")
    if (job.checkpoint or {}).get("live_bot_id") and not db.scalar(select(Recording).where(Recording.meeting_id==job.meeting_id)):
        raise HTTPException(409,"Start a new live capture for this meeting.")
    job.status="queued"; job.error=None
    job.stages={k:("pending" if v in ("failed","active") else v) for k,v in job.stages.items()}
    db.commit(); enqueue(jid); return {"status":"queued"}

@router.get("/meetings/{mid}/transcript")
def transcript(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    owned_meeting(db,user.id,mid)
    tr=db.scalar(select(Transcript).where(Transcript.meeting_id==mid))
    if not tr: raise HTTPException(404,"Transcript is not available yet")
    return {"language":tr.language,"speaker_mode":tr.speaker_mode,"segments":[
      {"id":s.id,"start":s.start,"end":s.end,"text":s.text,"speaker":s.speaker,"confirmed":s.confirmed}
      for s in db.scalars(select(Segment).where(Segment.transcript_id==tr.id).order_by(Segment.start))]}

@router.patch("/meetings/{mid}/speakers")
def speakers(mid:int,data:dict,user:User=Depends(current_user),db:Session=Depends(get_db)):
    owned_meeting(db,user.id,mid)
    tr=db.scalar(select(Transcript).where(Transcript.meeting_id==mid))
    if not tr: raise HTTPException(404,"Transcript unavailable")
    label,name=data.get("label"),data.get("name")
    if not isinstance(label,str) or not isinstance(name,str) or not 1<=len(name.strip())<=100: raise HTTPException(422,"Provide a speaker label and name")
    for s in db.scalars(select(Segment).where(Segment.transcript_id==tr.id,Segment.speaker==label)):
        s.speaker=name.strip(); s.confirmed=True
    db.commit(); return {"message":"Speaker updated"}

@router.get("/meetings/{mid}/summary")
def summary(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    return meeting_view(db,owned_meeting(db,user.id,mid),True)["report"]

@router.get("/meetings/{mid}/decisions")
def decisions(mid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    return meeting_view(db,owned_meeting(db,user.id,mid),True)["decisions"]

@router.patch("/meetings/{mid}/summary")
def edit_summary(mid:int,data:dict,user:User=Depends(current_user),db:Session=Depends(get_db)):
    owned_meeting(db,user.id,mid)
    s=db.scalar(select(Summary).where(Summary.meeting_id==mid))
    if not s: raise HTTPException(404,"Summary unavailable")
    for field in ("executive","detailed"):
        if field in data:
            if not isinstance(data[field],str) or not 1<=len(data[field])<=50000: raise HTTPException(422,"Summary must contain text")
            setattr(s,field,data[field])
    db.commit(); return {"message":"Summary saved"}
