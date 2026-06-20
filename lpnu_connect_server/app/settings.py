from pydantic import Field, computed_field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
]

_INSECURE_SECRETS = {"change-me-in-production", "", "secret", "jwt-secret"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    debug: bool = False
    log_level: str = Field(default="INFO", validation_alias="LOG_LEVEL")
    log_format: str = Field(default="text", validation_alias="LOG_FORMAT")  # text|json

    jwt_secret_key: str = Field(
        default="change-me-in-production",
        validation_alias="JWT_SECRET_KEY",
    )
    access_token_expire_minutes: int = Field(
        default=60 * 24,
        validation_alias="ACCESS_TOKEN_EXPIRE_MINUTES",
    )
    database_url: str = Field(
        default="postgresql+asyncpg://lpnu_connect:lpnu_connect@localhost:5435/lpnu_connect",
        validation_alias="DATABASE_URL",
    )
    db_pool_size: int = Field(default=10, validation_alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=20, validation_alias="DB_MAX_OVERFLOW")

    allowed_origins_csv: str = Field(
        default=",".join(_DEFAULT_ORIGINS),
        validation_alias="ALLOWED_ORIGINS",
    )
    dev_auth_secret: str | None = Field(default=None, validation_alias="DEV_AUTH_SECRET")

    # === Email (SMTP / AWS SES via SMTP) ===
    smtp_server: str = Field(default="", validation_alias="SMTP_SERVER")
    smtp_port: int = Field(default=587, validation_alias="SMTP_PORT")
    smtp_username: str = Field(default="", validation_alias="SMTP_USERNAME")
    smtp_password: str = Field(default="", validation_alias="SMTP_PASSWORD")
    smtp_use_tls: bool = Field(default=True, validation_alias="SMTP_USE_TLS")
    emails_from_email: str = Field(default="noreply@lpnu-connect.com", validation_alias="EMAILS_FROM_EMAIL")
    frontend_url: str = Field(default="http://localhost:3000", validation_alias="FRONTEND_URL")

    @model_validator(mode="after")
    def require_strong_jwt_secret_in_production(self) -> "Settings":
        if self.app_env == "production":
            if self.jwt_secret_key in _INSECURE_SECRETS:
                raise ValueError(
                    "JWT_SECRET_KEY must be set to a strong secret in production. "
                    "Use: openssl rand -hex 32"
                )
            if len(self.jwt_secret_key) < 32:
                raise ValueError(
                    "JWT_SECRET_KEY must be at least 32 characters in production."
                )
        return self

    @computed_field
    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @computed_field
    @property
    def allowed_origins(self) -> list[str]:
        raw = self.allowed_origins_csv.strip()
        parts = [
            x.strip()
            for x in raw.split(",")
            if x.strip() and x.strip() != "*"
        ]
        if not parts:
            return list(_DEFAULT_ORIGINS)
        return parts


settings = Settings()
