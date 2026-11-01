"""Settings from environment variables (06 §4). Locally they come from the repository's .env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    database_host: str = "localhost"
    database_port: int = 5432
    database_name: str = "minutes_todo"
    database_user: str = "app_user"
    database_password: str = ""
    # 06 §4, ADR-008: the Claude API key. Production puts it in SSM by 06 §11's steps.
    # Empty: AI extraction is off (E-AI-DISABLED).
    anthropic_api_key: str = ""
    # 05 §0.2: signs the session JWT. Production reads it from SSM (06 §4); at least 32 bytes.
    jwt_secret_key: str = ""
    # 05 §0.2: add Secure to the session cookie. false until the service runs on HTTPS (06 §3).
    cookie_secure: bool = False
    log_level: str = "INFO"
    app_env: str = "local"

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+psycopg://{self.database_user}:{self.database_password}"
            f"@{self.database_host}:{self.database_port}/{self.database_name}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
