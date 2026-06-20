import re
from pydantic import BaseModel, Field, field_validator


from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.shared.types import Role


from app.core.sanitize import clean_text


class ProfileCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    faculty: str = Field(..., min_length=2, max_length=100)
    dept: str | None = None
    course: int = Field(..., ge=1, le=6)
    group: str = Field(..., min_length=1, max_length=20)
    bio: str | None = Field(None, max_length=500)
    interests: list[str] = []
    telegram: str | None = None
    phone: str | None = None
    show_contacts: bool = False

    @field_validator("name", "faculty", "dept", "group")
    @classmethod
    def strip_html(cls, v: str | None) -> str | None:
        return clean_text(v)

    @field_validator("bio")
    @classmethod
    def strip_html_bio(cls, v: str | None) -> str | None:
        return clean_text(v, max_length=500)


class RegisterRequest(ProfileCreate):
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            raise ValueError("Invalid email address")
        return email


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            raise ValueError("Invalid email address")
        return email

class RegisterRequest(ProfileCreate):
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=8, max_length=128) # Збільшив мінімум до 8

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            raise ValueError("Invalid email address")
        return email

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not re.search(r"[A-Z]", value):
            raise ValueError("Пароль має містити хоча б одну велику літеру")
        if not re.search(r"[a-z]", value):
            raise ValueError("Пароль має містити хоча б одну малу літеру")
        if not re.search(r"\d", value):
            raise ValueError("Пароль має містити хоча б одну цифру")
        if not re.search(r"[!@#$%^&*(),.?\":{}|<>\-_]", value):
            raise ValueError("Пароль має містити хоча б один спеціальний символ")
        return value

class ProfileUpdate(BaseModel):
    name: str | None = Field(None, min_length=2, max_length=100)
    faculty: str | None = None
    dept: str | None = None
    course: int | None = Field(None, ge=1, le=6)
    group: str | None = None
    bio: str | None = Field(None, max_length=500)
    interests: list[str] | None = None
    telegram: str | None = None
    phone: str | None = None
    show_contacts: bool | None = None
    avatar_url: str | None = None


class BootstrapResponse(BaseModel):
    inserted: bool
    message: str


class ProfileResponse(BaseModel):
    uid: str
    name: str
    faculty: str
    dept: str | None = None
    course: int
    group: str
    bio: str | None = None
    interests: list[str] = []
    avatar_url: str | None = None
    role: Role = Role.STUDENT
    show_contacts: bool = False
    telegram: str | None = None
    phone: str | None = None
    email: str | None = None
    created_at: datetime | None = None


class LoginResponse(BaseModel):
    access_token: str
    expires_in: int
    token_type: str = "Bearer"
    profile: ProfileResponse


class PasswordResetRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=320)

    @field_validator("email")
    @classmethod
    def normalize(cls, value: str) -> str:
        return value.strip().lower()


class PasswordResetConfirm(BaseModel):
    token: str = Field(..., min_length=10, max_length=4096)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not re.search(r"[A-Z]", value):
            raise ValueError("Пароль має містити хоча б одну велику літеру")
        if not re.search(r"[a-z]", value):
            raise ValueError("Пароль має містити хоча б одну малу літеру")
        if not re.search(r"\d", value):
            raise ValueError("Пароль має містити хоча б одну цифру")
        if not re.search(r"[!@#$%^&*(),.?\":{}|<>\-_]", value):
            raise ValueError("Пароль має містити хоча б один спеціальний символ")
        return value
