import os,tempfile
from pathlib import Path
import pytest
_tmp=tempfile.TemporaryDirectory(prefix="meetflow-tests-")
os.environ["DATABASE_URL"]="sqlite:///"+str(Path(_tmp.name)/"test.db").replace("\\","/")
os.environ["STORAGE_DIR"]=str(Path(_tmp.name)/"audio")
os.environ["ENVIRONMENT"]="development"
os.environ["JWT_SECRET"]="test-only-secret-with-at-least-thirty-two-characters"

@pytest.fixture
def client(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.app.main import app
    from backend.app.database import Base,engine
    from backend.app import meeting_api
    Base.metadata.drop_all(engine)
    monkeypatch.setattr(meeting_api,"enqueue",lambda _:None)
    with TestClient(app) as c: yield c
