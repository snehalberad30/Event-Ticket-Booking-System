from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.database import SessionLocal, init_db
from app.models import Event


def _sample_events_data() -> list[dict]:
    now_utc = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return [
        {
            "event_code": "EH-MUS-101",
            "name": "Acoustic Sunset Live",
            "venue": "Skyline Amphitheater, Bengaluru",
            "category": "Music",
            "event_datetime": now_utc + timedelta(days=5, hours=18),
            "ticket_price": Decimal("45.00"),
            "available_seats": 120,
        },
        {
            "event_code": "EH-TECH-202",
            "name": "Python & FastAPI Craftsmanship Summit",
            "venue": "Innovation Convention Center, Pune",
            "category": "Technology",
            "event_datetime": now_utc + timedelta(days=9, hours=10),
            "ticket_price": Decimal("79.99"),
            "available_seats": 80,
        },
        {
            "event_code": "EH-ART-303",
            "name": "Contemporary Design & Digital Art Expo",
            "venue": "National Art Pavilion, Mumbai",
            "category": "Art",
            "event_datetime": now_utc + timedelta(days=14, hours=11),
            "ticket_price": Decimal("25.00"),
            "available_seats": 150,
        },
        {
            "event_code": "EH-BUS-404",
            "name": "Founders & Builders Networking Forum",
            "venue": "Metro Business Hub, Hyderabad",
            "category": "Business",
            "event_datetime": now_utc + timedelta(days=18, hours=15),
            "ticket_price": Decimal("59.50"),
            "available_seats": 60,
        },
        {
            "event_code": "EH-SPT-505",
            "name": "Midnight City 10K Charity Run",
            "venue": "Central Sports Complex, Delhi",
            "category": "Sports",
            "event_datetime": now_utc + timedelta(days=22, hours=20),
            "ticket_price": Decimal("30.00"),
            "available_seats": 200,
        },
        {
            "event_code": "EH-COM-606",
            "name": "Weekend Stand-Up Comedy Showcase",
            "venue": "Canvas Laugh Club, Chennai",
            "category": "Comedy",
            "event_datetime": now_utc + timedelta(days=27, hours=19),
            "ticket_price": Decimal("35.00"),
            "available_seats": 90,
        },
    ]


def seed_sample_events(db: Session) -> int:
    """Insert future sample events idempotently and return count created."""
    created_count = 0
    for item in _sample_events_data():
        exists = db.query(Event).filter(Event.event_code == item["event_code"]).first()
        if exists is None:
            db.add(Event(**item))
            created_count += 1
    if created_count > 0:
        db.commit()
    return created_count


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        count = seed_sample_events(db)
        print(f"Seeded {count} new sample event(s).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
