"""Opt-in live test. Sends the public JFK transcript to the configured AI provider."""
import os
from pathlib import Path
import pytest
@pytest.mark.skipif(os.getenv("MEETFLOW_LIVE_PROVIDER")!="1",reason="Requires configured provider key and Whisper model")
def test_live_provider(client,monkeypatch):
    from backend.app import meeting_api,workflow
    from .test_api import account,meeting
    monkeypatch.setattr(meeting_api,"enqueue",workflow.run)
    h=account(client); mid=meeting(client,h)
    with Path(__file__).with_name("jfk.wav").open("rb") as f:
        r=client.post("/api/recordings/upload",headers=h,data={"meeting_id":mid},files={"file":("speech.wav",f)})
    assert r.status_code==201,r.text
    job=client.get("/api/processing/"+str(r.json()["job_id"]),headers=h).json()
    assert job["status"]=="complete",job
    report=client.get(f"/api/meetings/{mid}/summary",headers=h).json()
    assert report["executive"] and report["detailed"]
