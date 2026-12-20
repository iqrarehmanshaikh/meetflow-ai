import json
import httpx,pytest
from backend.app import ai

@pytest.mark.parametrize("provider,host",[("groq","api.groq.com"),("gemini","generativelanguage.googleapis.com"),("openrouter","openrouter.ai"),("local","127.0.0.1")])
def test_provider_request_and_structured_response(monkeypatch,provider,host):
    monkeypatch.setattr(ai.settings,"ai_provider",provider)
    for key in ("groq_api_key","gemini_api_key","openrouter_api_key"):
        monkeypatch.setattr(ai.settings,key,"test-key")
    original=httpx.Client
    def handle(request):
        assert request.url.host==host
        data=json.loads(request.content)
        assert data["messages"][0]["role"]=="system"
        assert data["response_format"]["type"] in ("json_object","json_schema")
        return httpx.Response(200,json={"choices":[{"message":{"content":json.dumps({"executive":"Summary","detailed":"Details"})}}]})
    monkeypatch.setattr(ai.httpx,"Client",lambda **kw:original(transport=httpx.MockTransport(handle),**kw))
    assert ai.provider_call("Analyze","Transcript").executive=="Summary"

def test_missing_key_is_actionable(monkeypatch):
    monkeypatch.setattr(ai.settings,"ai_fallback_enabled",False)
    monkeypatch.setattr(ai.settings,"ai_provider","groq")
    monkeypatch.setattr(ai.settings,"groq_api_key","")
    with pytest.raises(ValueError,match="not configured"): ai.provider_call("Analyze","Transcript")
