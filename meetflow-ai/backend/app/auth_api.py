from datetime import datetime,timedelta,timezone
from email.message import EmailMessage
import hashlib,secrets,smtplib,logging,jwt
from fastapi import APIRouter,Depends,HTTPException,BackgroundTasks
from pydantic import BaseModel,EmailStr,Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from .database import get_db
from .models import User
from .schemas import Register,Login,UserOut
from .security import passwords,token_for,current_user
from .config import settings
router=APIRouter(prefix="/api/auth")
log=logging.getLogger(__name__)

@router.post("/register")
def register(data:Register,db:Session=Depends(get_db)):
    email=str(data.email).lower()
    if db.scalar(select(User).where(User.email==email)): raise HTTPException(409,"Email already registered")
    u=User(name=data.name.strip(),email=email,password_hash=passwords.hash(data.password))
    db.add(u)
    try: db.commit()
    except Exception:
        db.rollback(); raise HTTPException(409,"Could not register this email")
    return {"token":token_for(u.id,u.password_hash),"user":UserOut.model_validate(u)}

@router.post("/login")
def login(data:Login,db:Session=Depends(get_db)):
    u=db.scalar(select(User).where(User.email==str(data.email).lower()))
    if not u or not passwords.verify(data.password,u.password_hash): raise HTTPException(401,"Email or password is incorrect")
    return {"token":token_for(u.id,u.password_hash),"user":UserOut.model_validate(u)}

@router.get("/me")
def me(user:User=Depends(current_user)): return UserOut.model_validate(user)

class ProfileUpdate(BaseModel):
    name:str=Field(min_length=2,max_length=120)
class PasswordChange(BaseModel):
    current_password:str=Field(min_length=1,max_length=128)
    new_password:str=Field(min_length=10,max_length=128)

@router.patch("/profile")
def profile(data:ProfileUpdate,user:User=Depends(current_user),db:Session=Depends(get_db)):
    if not data.name.strip(): raise HTTPException(422,"Enter a name")
    user.name=data.name.strip(); db.commit()
    return UserOut.model_validate(user)

@router.post("/change-password")
def change_password(data:PasswordChange,user:User=Depends(current_user),db:Session=Depends(get_db)):
    if not passwords.verify(data.current_password,user.password_hash): raise HTTPException(400,"Current password is incorrect")
    user.password_hash=passwords.hash(data.new_password); db.commit()
    return {"token":token_for(user.id,user.password_hash),"user":UserOut.model_validate(user)}

class ResetRequest(BaseModel):
    email:EmailStr
class ResetPassword(BaseModel):
    token:str
    password:str=Field(min_length=10,max_length=128)

def signature(h): return hashlib.sha256(h.encode()).hexdigest()

def send_reset(email,token):
    msg=EmailMessage()
    msg["From"],msg["To"],msg["Subject"]=settings.mail_from,email,"Reset your MeetFlow password"
    msg.set_content(f"Reset your password within 30 minutes: {settings.public_url}/reset-password?token={token}")
    try:
        with smtplib.SMTP(settings.smtp_host,settings.smtp_port,timeout=20) as smtp:
            smtp.starttls()
            if settings.smtp_user: smtp.login(settings.smtp_user,settings.smtp_password)
            smtp.send_message(msg)
    except Exception: log.exception("Reset email delivery failed")

@router.post("/forgot-password")
def forgot(data:ResetRequest,background:BackgroundTasks,db:Session=Depends(get_db)):
    if not settings.smtp_host or not settings.mail_from: raise HTTPException(503,"Password reset email is not configured. Contact your administrator.")
    u=db.scalar(select(User).where(User.email==str(data.email).lower()))
    if u:
        token=jwt.encode({"sub":str(u.id),"purpose":"reset","version":signature(u.password_hash),
            "exp":datetime.now(timezone.utc)+timedelta(minutes=30)},settings.jwt_secret,algorithm="HS256")
        background.add_task(send_reset,u.email,token)
    return {"message":"If the account exists, a reset email has been requested."}

@router.post("/reset-password")
def reset(data:ResetPassword,db:Session=Depends(get_db)):
    try:
        p=jwt.decode(data.token,settings.jwt_secret,algorithms=["HS256"])
        u=db.get(User,int(p["sub"]))
        if p.get("purpose")!="reset" or not u or not secrets.compare_digest(p["version"],signature(u.password_hash)): raise ValueError()
    except (jwt.PyJWTError,ValueError,KeyError): raise HTTPException(400,"Reset link is invalid or expired")
    u.password_hash=passwords.hash(data.password); db.commit()
    return {"message":"Password updated"}
