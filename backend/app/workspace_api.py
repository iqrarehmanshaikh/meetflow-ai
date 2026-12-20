from fastapi import APIRouter,Depends,HTTPException
from fastapi.responses import StreamingResponse,JSONResponse
from sqlalchemy import select,func,update
from sqlalchemy.orm import Session
from pydantic import BaseModel
from .database import get_db
from .models import *
from .schemas import TaskIn,TaskOut,TaskPatch
from .security import current_user
from .common import owned_meeting,owned_task,meeting_view
from .config import settings
import io,json
router=APIRouter(prefix="/api")

@router.get("/tasks")
def tasks(user:User=Depends(current_user),db:Session=Depends(get_db)):
    return [TaskOut.model_validate(t) for t in db.scalars(select(Task).where(Task.user_id==user.id).order_by(Task.created_at.desc()))]

@router.post("/tasks",status_code=201)
def create_task(data:TaskIn,user:User=Depends(current_user),db:Session=Depends(get_db)):
    if data.meeting_id: owned_meeting(db,user.id,data.meeting_id)
    t=Task(user_id=user.id,**data.model_dump()); db.add(t); db.commit()
    return TaskOut.model_validate(t)

@router.patch("/tasks/{tid}")
def patch_task(tid:int,data:TaskPatch,user:User=Depends(current_user),db:Session=Depends(get_db)):
    t=owned_task(db,user.id,tid)
    for k,v in data.model_dump(exclude_unset=True).items():
        if v is not None or k=="deadline": setattr(t,k,v)
    db.commit(); return TaskOut.model_validate(t)

@router.delete("/tasks/{tid}")
def delete_task(tid:int,user:User=Depends(current_user),db:Session=Depends(get_db)):
    t=owned_task(db,user.id,tid); db.delete(t); db.commit()
    return {"message":"Task deleted"}

@router.get("/analytics")
def analytics(user:User=Depends(current_user),db:Session=Depends(get_db)):
    ms=list(db.scalars(select(Meeting).where(Meeting.user_id==user.id)))
    ts=list(db.scalars(select(Task).where(Task.user_id==user.id)))
    duration=db.scalar(select(func.sum(Recording.duration)).join(Meeting,Recording.meeting_id==Meeting.id).where(Meeting.user_id==user.id)) or 0
    activity,workload={},{}
    for m in ms:
        key=m.created_at.date().isoformat(); activity[key]=activity.get(key,0)+1
    for t in ts:
        if t.status!="Completed": workload[t.assignee]=workload.get(t.assignee,0)+1
    return {"meetings":len(ms),"duration":duration,"tasks":len(ts),"completed":sum(t.status=="Completed" for t in ts),
        "pending":sum(t.status!="Completed" for t in ts),"activity":activity,"workload":workload}

class Preferences(BaseModel):
    default_language:str="auto"
    summary_style:str="standard"
    keep_audio:bool=True
    notifications:bool=True

@router.get("/settings")
def preferences(user:User=Depends(current_user),db:Session=Depends(get_db)):
    p=db.get(UserSettings,user.id)
    return {"preferences":p.preferences if p else Preferences().model_dump(),"provider":settings.ai_provider}

@router.patch("/settings")
def save_preferences(data:Preferences,user:User=Depends(current_user),db:Session=Depends(get_db)):
    p=db.get(UserSettings,user.id)
    if not p: p=UserSettings(user_id=user.id); db.add(p)
    p.preferences=data.model_dump(); db.commit()
    return {"preferences":p.preferences}

@router.get("/notifications")
def notifications(user:User=Depends(current_user),db:Session=Depends(get_db)):
    return [{"id":n.id,"message":n.message,"read":n.read,"created_at":n.created_at}
        for n in db.scalars(select(Notification).where(Notification.user_id==user.id).order_by(Notification.created_at.desc()).limit(30))]

@router.post("/notifications/read")
def read_notifications(user:User=Depends(current_user),db:Session=Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id==user.id).values(read=True)); db.commit()
    return {"message":"Notifications marked read"}

@router.get("/meetings/{mid}/export")
def export(mid:int,format:str="pdf",user:User=Depends(current_user),db:Session=Depends(get_db)):
    m=owned_meeting(db,user.id,mid); view=meeting_view(db,m,True)
    if not view["report"]: raise HTTPException(404,"Report unavailable")
    view["tasks"]=[TaskOut.model_validate(t).model_dump(mode="json") for t in db.scalars(
        select(Task).where(Task.meeting_id==mid,Task.user_id==user.id))]
    if format=="json":
        return JSONResponse(json.loads(json.dumps(view,default=str)),headers={"Content-Disposition":f'attachment; filename="meetflow-{mid}.json"'})
    if format!="pdf": raise HTTPException(400,"Choose pdf or json")
    from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer
    from reportlab.lib.styles import getSampleStyleSheet
    from xml.sax.saxutils import escape
    buf=io.BytesIO(); doc=SimpleDocTemplate(buf); styles=getSampleStyleSheet(); story=[]
    def para(text,style="BodyText"):
        story.append(Paragraph(escape(str(text)).replace("\n","<br/>"),styles[style])); story.append(Spacer(1,8))
    para(m.title,"Title"); para("MeetFlow AI · Meeting report")
    for key in ("executive","detailed","topics","points","risks","followups"):
        para(key.title(),"Heading2")
        value=view["report"][key]
        for v in value if isinstance(value,list) else [value]: para(v)
    para("Decisions","Heading2")
    for d in view["decisions"]: para(d["text"])
    para("Tasks","Heading2")
    for t in view["tasks"]: para(f'{t["title"]} — {t["assignee"]} · {t["deadline"] or "No deadline"} · {t["status"]}')
    para("Participants","Heading2"); para(", ".join(view["participants"]) or "Not specified")
    doc.build(story); buf.seek(0)
    return StreamingResponse(buf,media_type="application/pdf",headers={"Content-Disposition":f'attachment; filename="meetflow-{mid}.pdf"'})
