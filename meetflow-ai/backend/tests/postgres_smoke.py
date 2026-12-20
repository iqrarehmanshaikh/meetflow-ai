"""Run after alembic upgrade head against a disposable PostgreSQL database."""
from fastapi.testclient import TestClient
from backend.app.main import app
import uuid
with TestClient(app) as client:
    email=f"smoke-{uuid.uuid4().hex}@example.com"
    r=client.post("/api/auth/register",json={"name":"Postgres Test","email":email,"password":"test-password-123"})
    assert r.status_code==200,r.text
    h={"Authorization":"Bearer "+r.json()["token"]}
    r=client.post("/api/meetings",headers=h,json={"title":"Migration smoke","consent":True})
    assert r.status_code==201,r.text
    mid=r.json()["id"]
    r=client.post("/api/tasks",headers=h,json={"title":"Verify persistence","meeting_id":mid})
    assert r.status_code==201,r.text
    assert client.get("/api/tasks",headers=h).json()[0]["meeting_id"]==mid
    assert client.delete(f"/api/meetings/{mid}",headers=h).status_code==200
    assert client.get("/api/tasks",headers=h).json()==[]
print("PostgreSQL migration, auth, meeting, task and cascade smoke passed")
