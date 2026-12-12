from datetime import datetime, time, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import Event, User, ensure_utc
from app.schemas import EventCreate, EventResponse, EventUpdate

router = APIRouter(prefix="/api/events", tags=["Events"])


def _parse_filter_date(raw_value: str, *, end_of_day: bool) -> datetime:
    """Parse an ISO date or datetime filter parameter into UTC."""
    stripped = raw_value.strip()
    try:
        if len(stripped) == 10:
            parsed_date = datetime.fromisoformat(stripped).date()
            boundary = time.max if end_of_day else time.min
            return datetime.combine(parsed_date, boundary, tzinfo=timezone.utc)
        return ensure_utc(datetime.fromisoformat(stripped.replace("Z", "+00:00")))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid date format: '{raw_value}'. Use ISO-8601 format (YYYY-MM-DD or datetime).",
        ) from exc


def _get_active_event_or_404(db: Session, event_id: int) -> Event:
    event = (
        db.query(Event)
        .filter(Event.id == event_id, Event.is_deleted.is_(False))
        .first()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )
    return event


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Create a new event (Admin only)."""
    existing = db.query(Event).filter(Event.event_code == payload.event_code).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An event with event code '{payload.event_code}' already exists.",
        )

    event = Event(**payload.model_dump())
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.get("", response_model=list[EventResponse])
def list_events(
    include_past: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List upcoming active events (admins may optionally pass include_past=true)."""
    query = db.query(Event).filter(Event.is_deleted.is_(False))
    if not (include_past and current_user.role == "admin"):
        now_utc = datetime.now(timezone.utc)
        query = query.filter(Event.event_datetime > now_utc)
    return query.order_by(Event.event_datetime.asc()).all()


@router.get("/search", response_model=list[EventResponse])
def search_events(
    name: str | None = Query(default=None),
    venue: str | None = Query(default=None),
    category: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    min_price: Decimal | None = Query(default=None, ge=0),
    max_price: Decimal | None = Query(default=None, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Search upcoming active events by name, venue, category, date range, and price range."""
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="min_price cannot be greater than max_price.",
        )

    start_dt = _parse_filter_date(start_date, end_of_day=False) if start_date else None
    end_dt = _parse_filter_date(end_date, end_of_day=True) if end_date else None
    if start_dt is not None and end_dt is not None and start_dt > end_dt:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_date cannot be after end_date.",
        )

    now_utc = datetime.now(timezone.utc)
    query = db.query(Event).filter(
        Event.is_deleted.is_(False),
        Event.event_datetime > now_utc,
    )

    if name and name.strip():
        query = query.filter(Event.name.ilike(f"%{name.strip()}%"))
    if venue and venue.strip():
        query = query.filter(Event.venue.ilike(f"%{venue.strip()}%"))
    if category and category.strip():
        query = query.filter(Event.category.ilike(f"%{category.strip()}%"))
    if start_dt is not None:
        query = query.filter(Event.event_datetime >= start_dt)
    if end_dt is not None:
        query = query.filter(Event.event_datetime <= end_dt)
    if min_price is not None:
        query = query.filter(Event.ticket_price >= min_price)
    if max_price is not None:
        query = query.filter(Event.ticket_price <= max_price)

    return query.order_by(Event.event_datetime.asc()).all()


@router.put("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: int,
    payload: EventUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Update an existing event (Admin only)."""
    event = _get_active_event_or_404(db, event_id)
    updates = payload.model_dump(exclude_unset=True)

    if "event_code" in updates and updates["event_code"] is not None:
        duplicate = (
            db.query(Event)
            .filter(Event.event_code == updates["event_code"], Event.id != event.id)
            .first()
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"An event with event code '{updates['event_code']}' already exists.",
            )

    for field, value in updates.items():
        if value is not None:
            setattr(event, field, value)

    db.commit()
    db.refresh(event)
    return event


@router.delete("/{event_id}")
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Soft-delete an event while preserving historical booking records (Admin only)."""
    event = _get_active_event_or_404(db, event_id)
    event.is_deleted = True
    event.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return {"detail": "Event deleted successfully."}
