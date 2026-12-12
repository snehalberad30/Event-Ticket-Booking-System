from datetime import datetime, timezone

import pytest

from app.create_admin import create_admin_user
from app.models import Event
from app.seed_data import seed_sample_events


def test_seed_sample_events_creates_future_events_idempotently(db_session):
    created_first = seed_sample_events(db_session)
    assert created_first >= 5

    events = db_session.query(Event).all()
    assert len(events) == created_first
    now_utc = datetime.now(timezone.utc)
    assert all(e.event_datetime > now_utc for e in events)

    created_second = seed_sample_events(db_session)
    assert created_second == 0


def test_search_invalid_date_and_start_after_end(client, user_headers):
    bad_date = client.get("/api/events/search?start_date=not-a-date", headers=user_headers)
    assert bad_date.status_code == 422

    inverted_dates = client.get(
        "/api/events/search?start_date=2028-05-10&end_date=2028-05-01",
        headers=user_headers,
    )
    assert inverted_dates.status_code == 422


def test_not_found_errors_on_cancel_and_add_seats(client, admin_headers, user_headers):
    assert client.post("/api/bookings/99999/cancel", headers=user_headers).status_code == 404
    assert (
        client.post("/api/events/99999/add-seats", json={"seats": 5}, headers=admin_headers).status_code
        == 404
    )


def test_create_admin_user_validation_and_promotion(db_session, regular_user):
    with pytest.raises(ValueError):
        create_admin_user(db_session, name="   ", email="a@example.com", password="StrongPassword123")

    with pytest.raises(ValueError):
        create_admin_user(db_session, name="Admin", email="a@example.com", password="short")

    promoted = create_admin_user(
        db_session,
        name="Promoted Admin",
        email=regular_user.email,
        password="NewStrongPassword123",
    )
    assert promoted.role == "admin"

    with pytest.raises(ValueError):
        create_admin_user(
            db_session,
            name="Duplicate Admin",
            email=regular_user.email,
            password="NewStrongPassword123",
        )
