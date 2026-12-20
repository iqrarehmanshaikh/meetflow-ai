from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from pwdlib import PasswordHash
import jwt,hashlib,secrets
from .config import settings
from .database import get_db
from .models import User

passwords = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)

def token_for(user_id: int, password_hash: str, purpose: str = "access", minutes: int = 60 * 24):
    return jwt.encode({"sub": str(user_id), "purpose": purpose, "version": hashlib.sha256(password_hash.encode()).hexdigest(),
        "exp": datetime.now(timezone.utc) + timedelta(minutes=minutes)}, settings.jwt_secret, algorithm="HS256")

def current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)):
    try:
        if not credentials:
            raise ValueError()
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=["HS256"])
        if payload.get("purpose") != "access":
            raise ValueError()
        user = db.get(User, int(payload["sub"]))
        if not user or not secrets.compare_digest(payload.get("version",""),hashlib.sha256(user.password_hash.encode()).hexdigest()):
            raise ValueError()
        return user
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, "Please sign in again")
