from contextlib import asynccontextmanager
from collections import defaultdict,deque
from threading import Lock
import time
from fastapi import FastAPI,Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import event,select,update
from .config import settings
from .database import Base,engine,SessionLocal
from .models import Job
from .workflow import enqueue
from .auth_api import router as auth
from .meeting_api import router as meetings
from .workspace_api import router as workspace

if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine,"connect")
    def foreign_keys(connection,_): connection.execute("PRAGMA foreign_keys=ON")

@asynccontextmanager
async def lifespan(app):
    if settings.environment=="development": Base.metadata.create_all(engine)
    settings.storage_dir.mkdir(parents=True,exist_ok=True)
    with SessionLocal() as db:
        # A single worker owns these jobs. Resume from completed checkpoints after restart.
        for job in db.scalars(select(Job).where(Job.status=="running")):
            job.status="queued"; job.error=None
            job.stages={k:("pending" if v=="active" else v) for k,v in job.stages.items()}
        queued=list(db.scalars(select(Job.id).where(Job.status=="queued"))); db.commit()
    for jid in queued: enqueue(jid)
    yield

app=FastAPI(title="MeetFlow AI",lifespan=lifespan)
app.add_middleware(CORSMiddleware,allow_origins=[s.strip() for s in settings.web_origins.split(",")],
    allow_methods=["GET","POST","PATCH","DELETE","OPTIONS"],allow_headers=["Authorization","Content-Type"])
hits,lock=defaultdict(deque),Lock()
@app.middleware("http")
async def limits(request:Request,call_next):
    if request.url.path=="/api/recordings/upload":
        length=request.headers.get("content-length")
        if length and length.isdigit() and int(length) > settings.max_audio_mb*1024*1024+1024*1024:
            return JSONResponse(status_code=413,content={"detail":"Audio exceeds the upload limit"})
    if request.url.path.startswith("/api/auth/"):
        key=request.client.host if request.client else "unknown"
        with lock:
            q=hits[key]
            while q and q[0]<time.monotonic()-60: q.popleft()
            if len(q)>=30: return JSONResponse(status_code=429,content={"detail":"Too many attempts. Try again in a minute."})
            q.append(time.monotonic())
    response=await call_next(request)
    response.headers["X-Content-Type-Options"]="nosniff"
    if request.url.path.startswith("/api/"): response.headers["Cache-Control"]="no-store"
    return response

@app.get("/api/health")
def health():
    from .llm_providers import configured_providers
    providers = configured_providers()
    return {"status": "ok", "provider": settings.ai_provider,
            "ai_configured": bool(providers), "configured_providers": providers}
app.include_router(auth)
app.include_router(meetings)
app.include_router(workspace)
