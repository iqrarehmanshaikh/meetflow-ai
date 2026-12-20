from pathlib import Path
import pytest
from backend.app import ai,workflow
from backend.app.database import SessionLocal
from backend.app.models import Job,Task

def account(client,email="alice@example.com"):
    r=client.post("/api/auth/register",json={"name":"Alice Test","email":email,"password":"long-password-123"})
    assert r.status_code==200,r.text
    return {"Authorization":"Bearer "+r.json()["token"]}

def meeting(client,h):
    r=client.post("/api/meetings",headers=h,json={"title":"Planning","participants":["Alice"],"consent":True})
    assert r.status_code==201,r.text
    return r.json()["id"]

def test_auth_and_isolation(client):
    a=account(client); b=account(client,"bob@example.com")
    mid=meeting(client,a)
    assert client.get("/api/meetings",headers=b).json()==[]
    assert client.get(f"/api/meetings/{mid}",headers=b).status_code==404
    assert client.delete(f"/api/meetings/{mid}",headers=b).status_code==404
    assert client.post("/api/tasks",headers=b,json={"title":"Hidden","meeting_id":mid}).status_code==404
    assert client.get("/api/tasks").status_code==401
    assert client.post("/api/auth/login",json={"email":"alice@example.com","password":"wrong"}).status_code==401
    assert client.post("/api/auth/login",json={"email":"alice@example.com","password":"long-password-123"}).status_code==200

def test_upload_validation_and_tasks(client):
    h=account(client); mid=meeting(client,h)
    assert client.post("/api/recordings/upload",headers=h,data={"meeting_id":mid},files={"file":("fake.wav",b"bad")}).status_code==415
    assert client.post("/api/meetings",headers=h,json={"title":"No consent"}).status_code==422
    r=client.post("/api/tasks",headers=h,json={"title":"Review plan","meeting_id":mid})
    assert r.status_code==201,r.text
    tid=r.json()["id"]
    assert client.patch(f"/api/tasks/{tid}",headers=h,json={"status":"Completed","deadline":"2027-01-05"}).json()["status"]=="Completed"
    assert client.get("/api/analytics",headers=h).json()["completed"]==1
    assert client.delete(f"/api/tasks/{tid}",headers=h).status_code==200

def test_real_audio_pipeline_with_stubbed_ai(client,monkeypatch):
    # Real audio decoding and persistence, deterministic AI substitutes for repeatable API tests.
    h=account(client); mid=meeting(client,h)
    fixture=Path(__file__).with_name("jfk.wav")
    with fixture.open("rb") as f:
        r=client.post("/api/recordings/upload",headers=h,data={"meeting_id":mid},files={"file":("speech.wav",f,"audio/wav")})
    assert r.status_code==201,r.text
    jid=r.json()["job_id"]
    monkeypatch.setattr(ai,"transcribe",lambda *_:("en",[{"start":0,"end":2,"text":"Alice will review the plan."}]))
    result=ai.AnalysisResult(executive="The plan needs review.",detailed="Alice will review the plan.",
        decisions=[ai.DecisionResult(text="Review the plan",evidence="Alice will review the plan.")],
        actions=[ai.ActionResult(title="Review the plan",assignee="Alice",evidence="Alice will review the plan.")])
    monkeypatch.setattr(ai,"analyze",lambda *_:result)
    workflow.run(jid)
    job=client.get(f"/api/processing/{jid}",headers=h).json()
    assert job["status"]=="complete",job
    assert job["stages"]["Speaker identification"]=="skipped"
    assert client.get(f"/api/meetings/{mid}/transcript",headers=h).json()["segments"][0]["text"].startswith("Alice")
    assert client.get(f"/api/meetings/{mid}/summary",headers=h).json()["executive"]
    assert len(client.get("/api/tasks",headers=h).json())==1
    assert client.get(f"/api/meetings/{mid}/export?format=pdf",headers=h).content.startswith(b"%PDF")
    workflow.run(jid)
    assert len(client.get("/api/tasks",headers=h).json())==1
    assert client.delete(f"/api/meetings/{mid}",headers=h).status_code==200
    assert client.get("/api/tasks",headers=h).json()==[]

def test_retry_checkpoint(client,monkeypatch):
    h=account(client); mid=meeting(client,h)
    with Path(__file__).with_name("jfk.wav").open("rb") as f:
        jid=client.post("/api/recordings/upload",headers=h,data={"meeting_id":mid},files={"file":("speech.wav",f)}).json()["job_id"]
    monkeypatch.setattr(ai,"transcribe",lambda *_:("en",[{"start":0,"end":1,"text":"Review the plan."}]))
    def fail(*_): raise ValueError("Provider unavailable")
    monkeypatch.setattr(ai,"analyze",fail);workflow.run(jid)
    j=client.get(f"/api/processing/{jid}",headers=h).json()
    assert j["status"]=="failed" and j["stages"]["Transcription"]=="complete"
    monkeypatch.setattr("backend.app.meeting_api.enqueue",lambda _:None)
    assert client.post(f"/api/processing/{jid}/retry",headers=h).status_code==200
    monkeypatch.setattr(ai,"analyze",lambda *_:ai.AnalysisResult(executive="Review",detailed="Review"))
    monkeypatch.setattr(ai,"transcribe",lambda *_:pytest.fail("Transcription should be reused"))
    workflow.run(jid)
    assert client.get(f"/api/processing/{jid}",headers=h).json()["status"]=="complete"

def test_evidence_validation(monkeypatch):
    r=ai.AnalysisResult(executive="Summary",detailed="Details",
      decisions=[ai.DecisionResult(text="Invented",evidence="not in transcript")],
      actions=[ai.ActionResult(title="Review",assignee="Ghost",evidence="Review the plan."),
               ai.ActionResult(title="Invented",evidence="not in transcript")])
    monkeypatch.setattr(ai,"provider_call",lambda *_:r)
    out=ai.analyze([{"start":0,"text":"Review the plan."}],["Alice"],"2026-12-20")
    assert not out.decisions and len(out.actions)==1
    assert out.actions[0].assignee is None and out.actions[0].needs_review

@pytest.mark.skipif(__import__("os").environ.get("MEETFLOW_LIVE_WHISPER")!="1",reason="Requires Whisper model download")
def test_live_whisper():
    language,segments=ai.transcribe(Path(__file__).with_name("jfk.wav"),"auto")
    assert language=="en" and segments and any("country" in s["text"].lower() for s in segments)
