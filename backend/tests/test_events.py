from datetime import datetime, timedelta, timezone

from app.models import Booking, Event


def _future_iso(days: int = 5) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _past_iso(days: int = 2) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def test_create_event_admin_only(client, admin_headers, user_headers):
    payload = {
        "event_code": "evt-101",
        "name": "Tech Summit 2027",
        "venue": "Bengaluru Convention Center",
        "category": "Technology",
        "event_datetime": _future_iso(10),
        "ticket_price": 49.99,
        "available_seats": 100,
    }

    unauth = client.post("/api/events", json=payload)
    assert unauth.status_code == 401

    forbidden = client.post("/api/events", json=payload, headers=user_headers)
    assert forbidden.status_code == 403

    created = client.post("/api/events", json=payload, headers=admin_headers)
    assert created.status_code == 201
    data = created.json()
    assert data["event_code"] == "EVT-101"
    assert data["name"] == "Tech Summit 2027"
    assert data["ticket_price"] == 49.99
    assert data["available_seats"] == 100


def test_create_event_duplicate_code_rejected(client, admin_headers):
    payload = {
        "event_code": "MUSIC-01",
        "name": "Indie Night",
        "venue": "City Arena",
        "category": "Music",
        "event_datetime": _future_iso(7),
        "ticket_price": 30.00,
        "available_seats": 50,
    }
    assert client.post("/api/events", json=payload, headers=admin_headers).status_code == 201

    duplicate = client.post(
        "/api/events",
        json={**payload, "event_code": "music-01", "name": "Another Show"},
        headers=admin_headers,
    )
    assert duplicate.status_code == 409
    assert "event code" in duplicate.json()["detail"].lower()


def test_create_event_rejects_negative_values(client, admin_headers):
    bad_seats = client.post(
        "/api/events",
        json={
            "event_code": "BAD-1",
            "name": "Bad Event",
            "venue": "Hall A",
            "category": "Art",
            "event_datetime": _future_iso(3),
            "ticket_price": 20.0,
            "available_seats": -5,
        },
        headers=admin_headers,
    )
    assert bad_seats.status_code == 422

    bad_price = client.post(
        "/api/events",
        json={
            "event_code": "BAD-2",
            "name": "Bad Price",
            "venue": "Hall A",
            "category": "Art",
            "event_datetime": _future_iso(3),
            "ticket_price": -10.0,
            "available_seats": 10,
        },
        headers=admin_headers,
    )
    assert bad_price.status_code == 422


def test_list_upcoming_events_excludes_past_and_deleted(client, admin_headers, user_headers, db_session):
    client.post(
        "/api/events",
        json={
            "event_code": "PAST-1",
            "name": "Past Concert",
            "venue": "Old Hall",
            "category": "Music",
            "event_datetime": _past_iso(2),
            "ticket_price": 25.0,
            "available_seats": 40,
        },
        headers=admin_headers,
    )
    future_later = client.post(
        "/api/events",
        json={
            "event_code": "FUT-2",
            "name": "Later Expo",
            "venue": "Main Hall",
            "category": "Business",
            "event_datetime": _future_iso(15),
            "ticket_price": 60.0,
            "available_seats": 80,
        },
        headers=admin_headers,
    ).json()
    future_sooner = client.post(
        "/api/events",
        json={
            "event_code": "FUT-1",
            "name": "Sooner Meetup",
            "venue": "Hub Space",
            "category": "Technology",
            "event_datetime": _future_iso(3),
            "ticket_price": 15.0,
            "available_seats": 30,
        },
        headers=admin_headers,
    ).json()
    to_delete = client.post(
        "/api/events",
        json={
            "event_code": "DEL-1",
            "name": "Cancelled Gala",
            "venue": "Grand Room",
            "category": "Social",
            "event_datetime": _future_iso(6),
            "ticket_price": 99.0,
            "available_seats": 20,
        },
        headers=admin_headers,
    ).json()

    del_resp = client.delete(f"/api/events/{to_delete['id']}", headers=admin_headers)
    assert del_resp.status_code == 200

    assert client.get("/api/events").status_code == 401

    resp = client.get("/api/events", headers=user_headers)
    assert resp.status_code == 200
    events = resp.json()
    assert [e["id"] for e in events] == [future_sooner["id"], future_later["id"]]


def test_search_events_filters_and_combinations(client, admin_headers, user_headers):
    now = datetime.now(timezone.utc)
    day_5 = (now + timedelta(days=5)).replace(hour=18, minute=0, second=0, microsecond=0)
    day_10 = (now + timedelta(days=10)).replace(hour=18, minute=0, second=0, microsecond=0)
    day_20 = (now + timedelta(days=20)).replace(hour=18, minute=0, second=0, microsecond=0)

    samples = [
        {
            "event_code": "SRCH-1",
            "name": "Jazz Under The Stars",
            "venue": "Skyline Amphitheater",
            "category": "Music",
            "event_datetime": day_5.isoformat(),
            "ticket_price": 35.0,
            "available_seats": 60,
        },
        {
            "event_code": "SRCH-2",
            "name": "Python FastAPI Workshop",
            "venue": "Innovation Hub",
            "category": "Technology",
            "event_datetime": day_10.isoformat(),
            "ticket_price": 75.0,
            "available_seats": 25,
        },
        {
            "event_code": "SRCH-3",
            "name": "Rock & Jazz Fusion",
            "venue": "Innovation Hub",
            "category": "Music",
            "event_datetime": day_20.isoformat(),
            "ticket_price": 120.0,
            "available_seats": 100,
        },
    ]
    for item in samples:
        assert client.post("/api/events", json=item, headers=admin_headers).status_code == 201

    by_name = client.get("/api/events/search?name=jazz", headers=user_headers)
    assert by_name.status_code == 200
    assert {e["event_code"] for e in by_name.json()} == {"SRCH-1", "SRCH-3"}

    by_venue = client.get("/api/events/search?venue=innovation", headers=user_headers)
    assert {e["event_code"] for e in by_venue.json()} == {"SRCH-2", "SRCH-3"}

    by_category = client.get("/api/events/search?category=music", headers=user_headers)
    assert {e["event_code"] for e in by_category.json()} == {"SRCH-1", "SRCH-3"}

    by_price = client.get("/api/events/search?min_price=40&max_price=100", headers=user_headers)
    assert [e["event_code"] for e in by_price.json()] == ["SRCH-2"]

    start_str = (now + timedelta(days=4)).date().isoformat()
    end_str = (now + timedelta(days=12)).date().isoformat()
    by_dates = client.get(
        f"/api/events/search?start_date={start_str}&end_date={end_str}",
        headers=user_headers,
    )
    assert {e["event_code"] for e in by_dates.json()} == {"SRCH-1", "SRCH-2"}

    combined = client.get(
        f"/api/events/search?name=jazz&venue=innovation&category=music&min_price=100&max_price=150&start_date={(now + timedelta(days=15)).date().isoformat()}",
        headers=user_headers,
    )
    assert [e["event_code"] for e in combined.json()] == ["SRCH-3"]

    bad_range = client.get("/api/events/search?min_price=100&max_price=50", headers=user_headers)
    assert bad_range.status_code == 422


def test_update_event_and_duplicate_code_guard(client, admin_headers, user_headers):
    evt1 = client.post(
        "/api/events",
        json={
            "event_code": "UPD-1",
            "name": "Original Name",
            "venue": "Hall 1",
            "category": "Tech",
            "event_datetime": _future_iso(5),
            "ticket_price": 50.0,
            "available_seats": 40,
        },
        headers=admin_headers,
    ).json()
    client.post(
        "/api/events",
        json={
            "event_code": "UPD-2",
            "name": "Second Event",
            "venue": "Hall 2",
            "category": "Tech",
            "event_datetime": _future_iso(8),
            "ticket_price": 60.0,
            "available_seats": 40,
        },
        headers=admin_headers,
    )

    forbidden = client.put(
        f"/api/events/{evt1['id']}",
        json={"name": "Hacked Name"},
        headers=user_headers,
    )
    assert forbidden.status_code == 403

    duplicate_code = client.put(
        f"/api/events/{evt1['id']}",
        json={"event_code": "upd-2"},
        headers=admin_headers,
    )
    assert duplicate_code.status_code == 409

    updated = client.put(
        f"/api/events/{evt1['id']}",
        json={"event_code": "UPD-1", "name": "Updated Event Name", "ticket_price": 65.50},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Updated Event Name"
    assert updated.json()["ticket_price"] == 65.50

    missing = client.put(
        "/api/events/99999",
        json={"name": "Ghost"},
        headers=admin_headers,
    )
    assert missing.status_code == 404


def test_delete_event_preserves_historical_bookings(
    client, admin_headers, user_headers, db_session, regular_user
):
    evt = client.post(
        "/api/events",
        json={
            "event_code": "HIST-1",
            "name": "Historical Gala",
            "venue": "Heritage Hall",
            "category": "Culture",
            "event_datetime": _future_iso(5),
            "ticket_price": 40.0,
            "available_seats": 20,
        },
        headers=admin_headers,
    ).json()

    booking = Booking(
        user_id=regular_user.id,
        event_id=evt["id"],
        num_tickets=2,
        total_price=80.00,
        status="confirmed",
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)

    assert client.delete(f"/api/events/{evt['id']}", headers=user_headers).status_code == 403

    del_resp = client.delete(f"/api/events/{evt['id']}", headers=admin_headers)
    assert del_resp.status_code == 200

    # Deleted event is hidden from upcoming listings and cannot be deleted again
    listed = client.get("/api/events", headers=user_headers).json()
    assert all(e["id"] != evt["id"] for e in listed)
    assert client.delete(f"/api/events/{evt['id']}", headers=admin_headers).status_code == 404

    # Historical booking record and event reference remain intact in SQLite
    db_session.expire_all()
    saved_booking = db_session.get(Booking, booking.id)
    saved_event = db_session.get(Event, evt["id"])
    assert saved_booking is not None
    assert saved_booking.total_price == 80
    assert saved_event is not None
    assert saved_event.is_deleted is True
