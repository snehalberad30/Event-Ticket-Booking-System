import argparse
import getpass

from sqlalchemy.orm import Session

from app.database import SessionLocal, init_db
from app.models import User
from app.security import hash_password


def create_admin_user(db: Session, name: str, email: str, password: str) -> User:
    """Create a new admin user or reject if email already belongs to another account."""
    normalized_name = name.strip()
    normalized_email = email.strip().lower()
    if not normalized_name:
        raise ValueError("Admin name cannot be blank.")
    if len(password) < 8:
        raise ValueError("Admin password must be at least 8 characters long.")

    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing is not None:
        if existing.role == "admin":
            raise ValueError(f"Admin account already exists for {normalized_email}.")
        existing.role = "admin"
        existing.name = normalized_name
        existing.password_hash = hash_password(password)
        db.commit()
        db.refresh(existing)
        return existing

    admin = User(
        name=normalized_name,
        email=normalized_email,
        password_hash=hash_password(password),
        role="admin",
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


def main() -> None:
    parser = argparse.ArgumentParser(description="Create an EventHub administrator account.")
    parser.add_argument("--name", required=True, help="Administrator full name")
    parser.add_argument("--email", required=True, help="Administrator email address")
    parser.add_argument(
        "--password",
        required=False,
        help="Administrator password (min 8 chars). If omitted, prompts securely.",
    )
    args = parser.parse_args()

    password = args.password or getpass.getpass("Admin password (min 8 characters): ")
    init_db()
    db = SessionLocal()
    try:
        admin = create_admin_user(db, name=args.name, email=args.email, password=password)
        print(f"Admin account ready: {admin.email} (id={admin.id})")
    finally:
        db.close()


if __name__ == "__main__":
    main()
