from datetime import datetime, timedelta, timezone

import jwt

from app.config import settings
from app.create_admin import create_admin_user
from app.models import User
from app.security import verify_password


def test_register_user_success(client, db_session):
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Alice Johnson",
            "email": "Alice@Example.com",
            "password": "StrongPassword123",
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "alice@example.com"
    assert data["name"] == "Alice Johnson"
    assert data["role"] == "user"
    assert "id" in data
    assert "password" not in data
    assert "password_hash" not in data

    saved_user = db_session.query(User).filter(User.email == "alice@example.com").first()
    assert saved_user is not None
    assert saved_user.password_hash != "StrongPassword123"
    assert verify_password("StrongPassword123", saved_user.password_hash) is True


def test_register_cannot_self_assign_admin_role(client, db_session):
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Mallory",
            "email": "mallory@example.com",
            "password": "StrongPassword123",
            "role": "admin",
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "user"
    saved_user = db_session.query(User).filter(User.email == "mallory@example.com").first()
    assert saved_user.role == "user"


def test_register_duplicate_email_rejected(client):
    payload = {
        "name": "Bob Smith",
        "email": "bob@example.com",
        "password": "StrongPassword123",
    }
    first_response = client.post("/api/auth/register", json=payload)
    assert first_response.status_code == 201

    second_response = client.post(
        "/api/auth/register",
        json={
            "name": "Bob Duplicate",
            "email": "BOB@example.com",
            "password": "AnotherPassword123",
        },
    )
    assert second_response.status_code == 409
    assert "already registered" in second_response.json()["detail"].lower()


def test_register_validation_errors(client):
    short_pw_resp = client.post(
        "/api/auth/register",
        json={"name": "Short", "email": "short@example.com", "password": "123"},
    )
    assert short_pw_resp.status_code == 422

    bad_email_resp = client.post(
        "/api/auth/register",
        json={"name": "Bad Email", "email": "not-an-email", "password": "StrongPassword123"},
    )
    assert bad_email_resp.status_code == 422

    blank_name_resp = client.post(
        "/api/auth/register",
        json={"name": "   ", "email": "blank@example.com", "password": "StrongPassword123"},
    )
    assert blank_name_resp.status_code == 422


def test_login_valid_credentials_returns_jwt(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Charlie",
            "email": "charlie@example.com",
            "password": "StrongPassword123",
        },
    )

    response = client.post(
        "/api/auth/login",
        json={"email": "CHARLIE@example.com", "password": "StrongPassword123"},
    )

    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "charlie@example.com"
    assert data["user"]["role"] == "user"

    decoded = jwt.decode(
        data["access_token"],
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    assert decoded["sub"] == str(data["user"]["id"])
    assert decoded["role"] == "user"


def test_login_invalid_credentials_rejected(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Dana",
            "email": "dana@example.com",
            "password": "StrongPassword123",
        },
    )

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "dana@example.com", "password": "WrongPassword!"},
    )
    assert wrong_pw.status_code == 401

    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "StrongPassword123"},
    )
    assert unknown_email.status_code == 401


def test_protected_auth_me_requires_valid_jwt(client):
    missing = client.get("/api/auth/me")
    assert missing.status_code == 401

    invalid = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer not-a-valid-jwt"},
    )
    assert invalid.status_code == 401

    expired_token = jwt.encode(
        {
            "sub": "1",
            "role": "user",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    expired = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired.status_code == 401


def test_create_admin_user_and_login(client, db_session):
    admin = create_admin_user(
        db_session,
        name="Site Admin",
        email="admin@eventhub.local",
        password="AdminStrongPassword123",
    )
    assert admin.role == "admin"

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "admin@eventhub.local", "password": "AdminStrongPassword123"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    assert login_resp.json()["user"]["role"] == "admin"

    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["role"] == "admin"
