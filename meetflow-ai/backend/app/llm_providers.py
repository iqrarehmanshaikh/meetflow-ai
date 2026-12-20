"""Ordered, quota-aware LLM requests."""
import time
import json, re
from contextvars import ContextVar
import httpx
from .config import settings

_used = ContextVar("used_llm_providers", default=())
_QUOTA_MARKERS = ("resource_exhausted", "insufficient_quota", "quota exceeded",
                  "rate limit", "rate_limit", "free tier", "insufficient credits",
                  "credit balance", "billing hard limit")

def reset_used_providers():
    _used.set(())

def used_providers():
    return list(_used.get())

def configurations():
    return {
        "groq": ("https://api.groq.com/openai/v1/chat/completions", settings.groq_api_key, settings.groq_model),
        "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", settings.gemini_api_key, settings.gemini_model),
        "openrouter": ("https://openrouter.ai/api/v1/chat/completions", settings.openrouter_api_key, settings.openrouter_model),
        "local": (settings.local_ai_url, settings.local_ai_key, settings.local_ai_model),
    }

def configured_providers():
    configs = configurations()
    primary = settings.ai_provider.strip().lower()
    order = [primary]
    if settings.ai_fallback_enabled:
        order += [p.strip().lower() for p in settings.ai_fallback_providers.split(",")]
    return list(dict.fromkeys(p for p in order if p in configs and configs[p][0]
                              and (p == "local" or configs[p][1])))

def quota_error(response):
    if response.status_code in (402, 429):
        return True
    if response.status_code in (400, 403):
        body = response.text.lower()
        return any(marker in body for marker in _QUOTA_MARKERS)
    return False

def request_analysis(prompt, content, response_model):
    configs = configurations()
    primary = settings.ai_provider.strip().lower()
    if primary not in configs:
        raise ValueError("Select groq, gemini, openrouter or local in AI_PROVIDER.")
    providers = configured_providers()
    if not providers:
        raise ValueError(f"The {primary} API key is not configured. Add it to the server .env and retry.")
    exhausted = []
    for provider in providers:
        url, key, model = configs[provider]
        payload = {"model": model, "messages": [{"role": "system", "content": prompt},
                   {"role": "user", "content": content}], "temperature": 0.1,
                   "response_format": {"type": "json_object"}, "max_tokens": 4096}
        if provider == "local":
            payload["response_format"] = {"type": "json_schema", "json_schema": {
                "name": "meeting_analysis", "schema": response_model.model_json_schema()}}
        with httpx.Client(timeout=600 if provider == "local" else 120) as client:
            for attempt in range(3):
                try:
                    response = client.post(url, headers={"Authorization": f"Bearer {key}"} if key else {}, json=payload)
                except httpx.RequestError as exc:
                    raise ValueError(f"Could not reach {provider}. Check the connection and retry.") from exc
                if quota_error(response):
                    exhausted.append(provider)
                    break
                if response.status_code in (502, 503, 504) and attempt < 2:
                    time.sleep(2 ** attempt)
                    continue
                if response.is_error:
                    raise ValueError(f"{provider} returned HTTP {response.status_code}. Check provider settings and retry.")
                try:
                    raw = response.json()["choices"][0]["message"]["content"]
                    if isinstance(raw, str):
                        raw = re.sub(r"^\s*```(?:json)?\s*|\s*```\s*$", "", raw, flags=re.I).strip()
                    result = response_model.model_validate_json(raw)
                except Exception as exc:
                    if attempt == 0:
                        payload["messages"][0]["content"] = prompt + "\nReturn only valid JSON matching the schema, without markdown."
                        continue
                    raise ValueError(f"The {provider} response was invalid after retry. Retry analysis.") from exc
                _used.set(tuple(dict.fromkeys((*_used.get(), provider))))
                return result
    raise ValueError("AI quota or rate limit reached for " + ", ".join(exhausted) +
                     ". Add another provider key or retry when quota resets.")
