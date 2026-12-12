from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.database import get_db
from app.main import app
from app.models import Booking, Event


def _create_event(client, admin_headers, *, code="EVT-BOOK-1", days=5, price=45.50, seats=10):
    dt = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
    resp = client.post(
        "/api/events",
        json={
            "event_code": code,
            "name": f"Event {code}",
            "venue": "Grand Theater",
            "category": "Music",
            "event_datetime": dt,
            "ticket_price": price,
            "available_seats": seats,
        },
        headers=admin_headers,
    )
    assert resp.status_code == 201
    return resp.json()


def test_book_tickets_success_and_persistence(client, admin_headers, user_headers, db_session):
    evt = _create_event(client, admin_headers, price=49.99, seats=10)

    assert client.post(f"/api/events/{evt['id']}/book", json={"num_tickets": 2}).status_code == 401

    resp = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 3},
        headers=user_headers,
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["num_tickets"] == 3
    assert data["total_price"] == 149.97
    assert data["status"] == "confirmed"
    assert data["event"]["event_code"] == "EVT-BOOK-1"

    events_after = client.get("/api/events", headers=user_headers).json()
    assert events_after[0]["available_seats"] == 7

    db_session.expire_all()
    saved_booking = db_session.get(Booking, data["id"])
    assert saved_booking is not None
    assert float(saved_booking.total_price) == 149.97


def test_book_invalid_ticket_quantities_keep_seats_unchanged(client, admin_headers, user_headers):
    evt = _create_event(client, admin_headers, code="INV-QTY", seats=8)

    for invalid_qty in [0, -2, 1.5, "two", True]:
        resp = client.post(
            f"/api/events/{evt['id']}/book",
            json={"num_tickets": invalid_qty},
            headers=user_headers,
        )
        assert resp.status_code == 422

    events_after = client.get("/api/events", headers=user_headers).json()
    assert events_after[0]["available_seats"] == 8


def test_book_insufficient_seats_keeps_seats_unchanged(client, admin_headers, user_headers):
    evt = _create_event(client, admin_headers, code="LOW-SEATS", seats=4)

    resp = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 5},
        headers=user_headers,
    )
    assert resp.status_code == 400
    assert "not enough" in resp.json()["detail"].lower() or "insufficient" in resp.json()["detail"].lower()

    events_after = client.get("/api/events", headers=user_headers).json()
    assert events_after[0]["available_seats"] == 4


def test_book_past_or_deleted_event_rejected(client, admin_headers, user_headers):
    past_evt = _create_event(client, admin_headers, code="PAST-BOOK", days=-1, seats=10)
    past_resp = client.post(
        f"/api/events/{past_evt['id']}/book",
        json={"num_tickets": 1},
        headers=user_headers,
    )
    assert past_resp.status_code == 400

    future_evt = _create_event(client, admin_headers, code="DEL-BOOK", days=4, seats=10)
    assert client.delete(f"/api/events/{future_evt['id']}", headers=admin_headers).status_code == 200
    del_resp = client.post(
        f"/api/events/{future_evt['id']}/book",
        json={"num_tickets": 1},
        headers=user_headers,
    )
    assert del_resp.status_code == 404


def test_historical_booking_price_preserved_when_event_price_changes(
    client, admin_headers, user_headers
):
    evt = _create_event(client, admin_headers, code="PRICE-HIST", price=40.00, seats=10)

    booking = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 2},
        headers=user_headers,
    ).json()
    assert booking["total_price"] == 80.00

    update_resp = client.put(
        f"/api/events/{evt['id']}",
        json={"ticket_price": 75.00},
        headers=admin_headers,
    )
    assert update_resp.status_code == 200

    my_bookings = client.get("/api/bookings/me", headers=user_headers).json()
    assert len(my_bookings) == 1
    assert my_bookings[0]["total_price"] == 80.00


def test_my_bookings_returns_only_logged_in_users_bookings(
    client, admin_headers, user_headers, second_user_headers
):
    evt = _create_event(client, admin_headers, code="ISOLATED-BK", seats=10)

    b1 = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 2},
        headers=user_headers,
    ).json()
    b2 = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 1},
        headers=second_user_headers,
    ).json()

    assert client.get("/api/bookings/me").status_code == 401

    user1_bookings = client.get("/api/bookings/me", headers=user_headers).json()
    assert [b["id"] for b in user1_bookings] == [b1["id"]]

    user2_bookings = client.get("/api/bookings/me", headers=second_user_headers).json()
    assert [b["id"] for b in user2_bookings] == [b2["id"]]


def test_cancel_booking_restores_seats_and_prevents_double_cancel(
    client, admin_headers, user_headers, second_user_headers
):
    evt = _create_event(client, admin_headers, code="CANCEL-1", seats=10)
    booking = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 4},
        headers=user_headers,
    ).json()

    # Another user cannot cancel someone else's booking
    other_cancel = client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers=second_user_headers,
    )
    assert other_cancel.status_code == 403

    # Owner cancels before event starts
    cancel_resp = client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers=user_headers,
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    # Seats restored
    events_after = client.get("/api/events", headers=user_headers).json()
    assert events_after[0]["available_seats"] == 10

    # Cancelled booking stays in booking history
    history = client.get("/api/bookings/me", headers=user_headers).json()
    assert len(history) == 1
    assert history[0]["status"] == "cancelled"

    # Double cancellation is rejected and does not restore seats again
    double_cancel = client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers=user_headers,
    )
    assert double_cancel.status_code == 409
    events_after_double = client.get("/api/events", headers=user_headers).json()
    assert events_after_double[0]["available_seats"] == 10


def test_cancel_booking_after_event_starts_rejected(
    client, admin_headers, user_headers, db_session
):
    evt = _create_event(client, admin_headers, code="STARTED-EVT", days=2, seats=10)
    booking = client.post(
        f"/api/events/{evt['id']}/book",
        json={"num_tickets": 2},
        headers=user_headers,
    ).json()

    # Move event start time into the past to simulate an already-started event
    db_event = db_session.get(Event, evt["id"])
    db_event.event_datetime = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.commit()

    cancel_resp = client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers=user_headers,
    )
    assert cancel_resp.status_code == 400

    db_session.expire_all()
    assert db_session.get(Booking, booking["id"]).status == "confirmed"
    assert db_session.get(Event, evt["id"]).available_seats == 8


def test_admin_add_seats_and_validation(client, admin_headers, user_headers):
    evt = _create_event(client, admin_headers, code="SEATS-ADD", seats=5)

    assert client.post(f"/api/events/{evt['id']}/add-seats", json={"seats": 5}).status_code == 401
    assert (
        client.post(
            f"/api/events/{evt['id']}/add-seats",
            json={"seats": 5},
            headers=user_headers,
        ).status_code
        == 403
    )

    for bad_seats in [0, -3, 2.5, False]:
        resp = client.post(
            f"/api/events/{evt['id']}/add-seats",
            json={"seats": bad_seats},
            headers=admin_headers,
        )
        assert resp.status_code == 422

    added = client.post(
        f"/api/events/{evt['id']}/add-seats",
        json={"seats": 12},
        headers=admin_headers,
    )
    assert added.status_code == 200
    assert added.json()["available_seats"] == 17


def test_concurrent_booking_prevents_overbooking(test_db_engine, admin_headers, user_headers):
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=test_db_engine,
    )

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as setup_client:
            evt = _create_event(setup_client, admin_headers, code="CONC-1", seats=5)

        def attempt_booking():
            with TestClient(app) as worker_client:
                return worker_client.post(
                    f"/api/events/{evt['id']}/book",
                    json={"num_tickets": 2},
                    headers=user_headers,
                )

        with ThreadPoolExecutor(max_workers=6) as executor:
            responses = list(executor.map(lambda _: attempt_booking(), range(6)))

        succeeded = [r for r in responses if r.status_code == 201]
        rejected = [r for r in responses if r.status_code == 400]

        assert len(succeeded) == 2
        assert len(rejected) == 4

        with TestingSessionLocal() as verify_db:
            final_event = verify_db.get(Event, evt["id"])
            assert final_event.available_seats == 1
    finally:
        app.dependency_overrides.clear()
