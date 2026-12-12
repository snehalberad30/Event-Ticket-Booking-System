from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator

from app.models import ensure_utc


def _strip_non_blank(value: str, field_label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{field_label} cannot be blank.")
    return stripped


def _quantize_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class UserCreate(BaseModel):
    """Payload for public user registration."""

    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def validate_non_blank_name(cls, value: str) -> str:
        return _strip_non_blank(value, "Name")

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserLogin(BaseModel):
    """Payload for user login."""

    email: EmailStr
    password: str = Field(..., min_length=1)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserResponse(BaseModel):
    """Public user representation without sensitive fields."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    role: str
    created_at: datetime


class TokenResponse(BaseModel):
    """JWT login response."""

    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class EventCreate(BaseModel):
    """Payload for creating a new event."""

    event_code: str = Field(..., min_length=1, max_length=50)
    name: str = Field(..., min_length=1, max_length=200)
    venue: str = Field(..., min_length=1, max_length=200)
    category: str = Field(..., min_length=1, max_length=100)
    event_datetime: datetime
    ticket_price: Decimal = Field(..., ge=0)
    available_seats: int = Field(..., ge=0)

    @field_validator("event_code")
    @classmethod
    def normalize_event_code(cls, value: str) -> str:
        return _strip_non_blank(value, "Event code").upper()

    @field_validator("name", "venue", "category")
    @classmethod
    def validate_text_fields(cls, value: str, info) -> str:
        return _strip_non_blank(value, info.field_name.capitalize())

    @field_validator("event_datetime")
    @classmethod
    def normalize_datetime(cls, value: datetime) -> datetime:
        return ensure_utc(value)

    @field_validator("ticket_price")
    @classmethod
    def normalize_price(cls, value: Decimal) -> Decimal:
        return _quantize_money(value)


class EventUpdate(BaseModel):
    """Payload for updating an existing event."""

    event_code: str | None = Field(default=None, min_length=1, max_length=50)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    venue: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    event_datetime: datetime | None = None
    ticket_price: Decimal | None = Field(default=None, ge=0)
    available_seats: int | None = Field(default=None, ge=0)

    @field_validator("event_code")
    @classmethod
    def normalize_event_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_non_blank(value, "Event code").upper()

    @field_validator("name", "venue", "category")
    @classmethod
    def validate_text_fields(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return _strip_non_blank(value, info.field_name.capitalize())

    @field_validator("event_datetime")
    @classmethod
    def normalize_datetime(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return ensure_utc(value)

    @field_validator("ticket_price")
    @classmethod
    def normalize_price(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        return _quantize_money(value)


class EventResponse(BaseModel):
    """Public event representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    event_datetime: datetime
    ticket_price: Decimal
    available_seats: int

    @field_serializer("ticket_price")
    def serialize_price(self, value: Decimal) -> float:
        return float(value)


def _validate_positive_whole_number(value: object, field_label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{field_label} must be a whole number.")
    if value < 1:
        raise ValueError(f"{field_label} must be at least 1.")
    return value


class BookingCreate(BaseModel):
    """Payload for booking event tickets."""

    num_tickets: int

    @field_validator("num_tickets", mode="before")
    @classmethod
    def validate_num_tickets(cls, value: object) -> int:
        return _validate_positive_whole_number(value, "Ticket count")


class AddSeatsRequest(BaseModel):
    """Payload for adding seats to an event."""

    seats: int

    @field_validator("seats", mode="before")
    @classmethod
    def validate_seats(cls, value: object) -> int:
        return _validate_positive_whole_number(value, "Added seats")


class BookingResponse(BaseModel):
    """Booking record returned to the authenticated owner."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    num_tickets: int
    total_price: Decimal
    booking_datetime: datetime
    status: str
    event: EventResponse

    @field_serializer("total_price")
    def serialize_total_price(self, value: Decimal) -> float:
        return float(value)
