from fastapi import HTTPException
from sqlalchemy import select, func
from .models import *

def owned_meeting(db, uid, mid):
    m=db.scalar(select(Meeting).where(Meeting.id==mid,Meeting.user_id==uid))
    if not m: raise HTTPException(404,"Meeting not found")
    return m

def owned_task(db, uid, tid):
    t=db.scalar(select(Task).where(Task.id==tid,Task.user_id==uid))
    if not t: raise HTTPException(404,"Task not found")
    return t

def meeting_view(db,m,detail=False):
    rec=db.scalar(select(Recording).where(Recording.meeting_id==m.id))
    job=db.scalar(select(Job).where(Job.meeting_id==m.id))
    s=db.scalar(select(Summary).where(Summary.meeting_id==m.id))
    v={"id":m.id,"title":m.title,"description":m.description,"kind":m.kind,"language":m.language,
       "notes":m.notes,"consent":m.consent,"created_at":m.created_at,
       "participants":list(db.scalars(select(Participant.name).where(Participant.meeting_id==m.id))),
       "duration":rec.duration if rec else 0,"has_audio":bool(rec and rec.path),
       "status":job.status if job else "draft","job_id":job.id if job else None,
       "summary":s.executive if s else "",
       "task_count":db.scalar(select(func.count(Task.id)).where(Task.meeting_id==m.id))}
    if detail:
        v["report"]={k:getattr(s,k) for k in ("executive","detailed","topics","points","risks","followups")} if s else None
        v["decisions"]=[{"text":d.text,"evidence":d.evidence} for d in db.scalars(select(Decision).where(Decision.meeting_id==m.id))]
    return v
