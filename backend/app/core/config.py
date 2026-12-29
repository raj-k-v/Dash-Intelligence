from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Server-side configuration loaded from backend/.env."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Dash Intelligence API"
    environment: str = "development"
    database_url: str | None = None
    demo_readonly_database_url: str | None = Field(default=None, repr=False)
    supabase_url: str | None = None
    supabase_publishable_key: str | None = Field(default=None, repr=False)
    supabase_anon_key: str | None = None
    supabase_service_role_key: str | None = Field(default=None, repr=False)
    frontend_origin: str | None = None
    demo_guest_access_enabled: bool = False
    groq_api_key: str | None = Field(default=None, repr=False)
    groq_model: str = "openai/gpt-oss-20b"
    demo_documents_path: Path = Path(__file__).resolve().parents[3] / "demo_data" / "documents"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dimensions: int = 384

    def allowed_frontend_origins(self) -> list[str]:
        origins = [self.frontend_origin.rstrip("/")] if self.frontend_origin else []
        if self.environment == "development":
            origins.extend(["http://localhost:5173", "http://127.0.0.1:5173"])
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
