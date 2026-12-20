from datetime import date
from typing import Literal
from pydantic import BaseModel, Field, EmailStr, ConfigDict

class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)

class Register(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)

class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

class UserOut(ORM):
    id: int
    name: str
    email: str

class MeetingIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    kind: Literal["Team Meeting","Client Meeting","Project Discussion","Brainstorming","Interview","Other"] = "Team Meeting"
    participants: list[str] = Field(default_factory=list, max_length=100)
    language: str = Field(default="auto", max_length=30)
    notes: str = Field(default="", max_length=5000)
    consent: bool = False

Status = Literal["To Do","In Progress","Completed","Blocked"]
Priority = Literal["Low","Medium","High","Urgent"]

class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    assignee: str = Field(default="Unassigned", max_length=120)
    deadline: date | None = None
    priority: Priority = "Medium"
    status: Status = "To Do"
    meeting_id: int | None = None
    needs_review: bool = False

class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    assignee: str | None = Field(default=None, max_length=120)
    deadline: date | None = None
    priority: Priority | None = None
    status: Status | None = None
    needs_review: bool | None = None

class TaskOut(ORM):
    id: int
    meeting_id: int | None
    title: str
    description: str
    assignee: str
    deadline: date | None
    priority: str
    status: str
    needs_review: bool
    created_at: __import__("datetime").datetime
