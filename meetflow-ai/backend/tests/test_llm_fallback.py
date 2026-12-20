import json
import httpx
import pytest
from backend.app import ai

@pytest.fixture
def providers(monkeypatch):
    for name, value in {"ai_provider":"groq", "ai_fallback_enabled":True,
                        "ai_fallback_providers":"groq,openrouter,gemini",
                        "groq_api_key":"groq-test", "openrouter_api_key":"router-test",
                        "gemini_api_key":"gemini-test"}.items():
        monkeypatch.setattr(ai.settings,name,value)
    from backend.app import llm_providers
    llm_providers.reset_used_providers()
    return llm_providers

def transport(monkeypatch, responses):
    calls = []
    original = httpx.Client
    def handle(request):
        calls.append((request.url.host, request.headers.get("authorization")))
        status, body = responses.pop(0)
        if status == 200:
            return httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(
                {"executive":"Summary","detailed":"Details"})}}]})
        return httpx.Response(status,json=body)
    monkeypatch.setattr(httpx,"Client",lambda **kw:original(transport=httpx.MockTransport(handle),**kw))
    return calls

@pytest.mark.parametrize("status,body",[(429,{}),(402,{}),(403,{"error":"RESOURCE_EXHAUSTED"}),
                                      (400,{"error":"insufficient_quota"})])
def test_quota_switches_to_next_key(monkeypatch,providers,status,body):
    calls=transport(monkeypatch,[(status,body),(200,{})])
    assert ai.provider_call("Analyze","Transcript").executive=="Summary"
    assert calls==[("api.groq.com","Bearer groq-test"),("openrouter.ai","Bearer router-test")]
    assert providers.used_providers()==["openrouter"]

def test_missing_key_skipped_and_primary_first(monkeypatch,providers):
    monkeypatch.setattr(ai.settings,"ai_provider","gemini")
    monkeypatch.setattr(ai.settings,"groq_api_key","")
    assert providers.configured_providers()==["gemini","openrouter"]
    calls=transport(monkeypatch,[(429,{}),(200,{})])
    ai.provider_call("Analyze","Transcript")
    assert [c[0] for c in calls]==["generativelanguage.googleapis.com","openrouter.ai"]

def test_auth_error_does_not_share_with_another_provider(monkeypatch,providers):
    calls=transport(monkeypatch,[(401,{"error":"bad key"})])
    with pytest.raises(ValueError,match="HTTP 401"):
        ai.provider_call("Analyze","Transcript")
    assert len(calls)==1

def test_disabled_and_all_exhausted(monkeypatch,providers):
    monkeypatch.setattr(ai.settings,"ai_fallback_enabled",False)
    calls=transport(monkeypatch,[(429,{})])
    with pytest.raises(ValueError,match="quota or rate limit"):
        ai.provider_call("Analyze","Transcript")
    assert len(calls)==1
