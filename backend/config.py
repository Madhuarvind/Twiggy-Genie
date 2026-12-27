from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    database_url: str = "sqlite:///./twiggy.db"
    jwt_secret: str = "twiggy-genie-dev-secret-change-in-prod"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 72
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    order_tick_seconds: int = 10
    confirmation_ttl_seconds: int = 300
    high_value_threshold: int = 2000
    allowed_origins: str = "*"
    enable_dns_rebinding_protection: bool = False


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.app_env.lower() == "production":
        if len(settings.jwt_secret) < 32 or settings.jwt_secret == "twiggy-genie-dev-secret-change-in-prod":
            raise RuntimeError("Production requires a unique JWT_SECRET of at least 32 characters.")
    return settings
