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
        db.execute(update(Job).where(Job.status=="running").values(status="failed",error="Processing was interrupted. Retry to continue."))
        queued=list(db.scalars(select(Job.id).where(Job.status=="queued"))); db.commit()
    for jid in queued: enqueue(jid)
    yield

app=FastAPI(title="MeetFlow AI",lifespan=lifespan)
app.add_middleware(CORSMiddleware,allow_origins=[s.strip() for s in settings.web_origins.split(",")],
    allow_methods=["GET","POST","PATCH","DELETE","OPTIONS"],allow_headers=["Authorization","Content-Type"])
hits,lock=defaultdict(deque),Lock()
@app.middleware("http")
async def limits(request:Request,call_next):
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
    return {"status":"ok","provider":settings.ai_provider,"ai_configured":bool({
      "groq":settings.groq_api_key,"gemini":settings.gemini_api_key,"openrouter":settings.openrouter_api_key}.get(settings.ai_provider))}
app.include_router(auth)
app.include_router(meetings)
app.include_router(workspace)
