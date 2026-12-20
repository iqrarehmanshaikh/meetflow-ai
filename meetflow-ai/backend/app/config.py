from functools import lru_cache
from pathlib import Path
import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    environment: str = "development"
    database_url: str = "sqlite:///./meetflow.db"
    jwt_secret: str = ""
    web_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    ai_provider: str = "groq"
    ai_fallback_enabled: bool = True
    ai_fallback_providers: str = "groq,openrouter,gemini"
    groq_api_key: str = ""
    gemini_api_key: str = ""
    openrouter_api_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"
    gemini_model: str = "gemini-3.5-flash-lite"
    openrouter_model: str = "z-ai/glm-5.3:free"
    local_ai_url: str = "http://127.0.0.1:8081/v1/chat/completions"
    local_ai_model: str = "local-model"
    local_ai_key: str = ""
    whisper_model: str = "base"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    whisper_cpu_threads: int = 8
    whisper_beam_size: int = 1
    diarization_enabled: bool = False
    hf_token: str = ""
    storage_dir: Path = Path("backend/storage")
    max_audio_mb: int = 200
    recall_api_key: str = ""
    recall_region: str = "us-east-1"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""
    public_url: str = "http://localhost:5173"

    def model_post_init(self, context):
        if self.environment == "production" and len(self.jwt_secret) < 32:
            raise ValueError("Production requires a JWT_SECRET of at least 32 characters")
        if not self.jwt_secret:
            self.jwt_secret = secrets.token_urlsafe(48)

@lru_cache
def get_settings():
    return Settings()

settings = get_settings()
