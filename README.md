# EventHub — Event Ticket Booking System

EventHub is a full-stack Event Ticket Booking System built for the **Incubyte Software Craftsperson Apprenticeship** assessment. It provides secure user and admin authentication, event discovery with multi-filter search, atomic ticket booking with historical price preservation, owner-only booking cancellations with seat restoration, and an admin management dashboard.

---

## Features

- **Role-Based JWT Authentication:** User registration, secure login with `bcrypt` password hashing, and protected endpoints using JSON Web Tokens (`HS256`).
- **Secure Admin Provisioning:** Public registration always assigns the standard `user` role. Administrators are created separately through a documented CLI command.
- **Upcoming Event Discovery & Multi-Filter Search:** Browse upcoming active events and filter by name, venue, category, date range, price range, or any combination.
- **Atomic Ticket Booking & Concurrency Safety:** Whole-number ticket validation, live total price preview in the UI, past/sold-out blocking, and atomic conditional SQL updates to prevent overbooking under concurrent requests.
- **Historical Price Preservation:** Each booking stores `total_price` using the ticket price at the moment of booking; future event price edits never alter past booking records.
- **Booking History & Cancellation:** Users can view only their own bookings (confirmed and cancelled) and cancel confirmed bookings before the event starts, automatically restoring seats.
- **Admin Dashboard:** Admins can create events, update event details, add positive whole-number seat batches, and soft-delete events while preserving historical booking records.
- **Responsive UI:** Mobile and desktop navigation, accessible form labels, loading/empty/error states, and confirmation dialogs for destructive actions.

---

## Technology Stack

- **Backend:** Python 3.14, FastAPI, SQLAlchemy 2.x, Pydantic v2, PyJWT, `bcrypt`
- **Database:** Persistent SQLite (`eventhub.db`) with foreign keys and busy-timeout concurrency protection
- **Backend Testing:** Pytest, `pytest-cov`, `httpx`
- **Frontend:** React 18, Vite 6, React Router v6, Tailwind CSS v4, Lucide React icons
- **Frontend Testing:** Vitest, React Testing Library, `jsdom`
- **Version Control:** Git with Red-Green-Refactor TDD commits and AI co-author trailers

---

## Architecture

```text
+---------------------------+         HTTP / JSON (JWT Bearer)        +-----------------------------+
|   React + Vite Frontend   |  ------------------------------------>  |   FastAPI REST Backend      |
|  (Tailwind CSS + Router)  |  <------------------------------------  |  (Pydantic + Auth + Routes) |
+---------------------------+      Vite /api proxy or VITE_API_BASE   +--------------+--------------+
                                                                                     |
                                                                              SQLAlchemy ORM
                                                                                     |
                                                                      +--------------v--------------+
                                                                      |  Persistent SQLite Database |
                                                                      |   (users, events, bookings) |
                                                                      +-----------------------------+
```

- The React SPA communicates with `/api/*` endpoints via `frontend/src/api/client.js`, attaching the stored JWT in the `Authorization: Bearer <token>` header.
- FastAPI validates request payloads via Pydantic schemas (`backend/app/schemas.py`), enforces authentication and role checks via dependencies (`backend/app/dependencies.py`), and performs atomic SQL updates against SQLite (`backend/app/database.py`).

---

## Project Structure

```text
event-ticket-booking-system/
├── .env.example                    # Environment variable template
├── .gitignore                      # Excludes .venv, node_modules, .env, *.db, dist
├── README.md                       # Project documentation
├── backend/
│   ├── pytest.ini                  # Pytest configuration
│   ├── requirements.txt            # Python backend dependencies
│   ├── app/
│   │   ├── main.py                 # FastAPI app, lifespan, CORS, router registration
│   │   ├── config.py               # Pydantic settings (.env loader)
│   │   ├── database.py             # SQLAlchemy engine, PRAGMA foreign_keys/busy_timeout, SessionLocal
│   │   ├── models.py               # User, Event, Booking ORM models + UTCDateTime type
│   │   ├── schemas.py              # Request/response validation schemas
│   │   ├── security.py             # bcrypt hashing and JWT create/decode helpers
│   │   ├── dependencies.py         # get_current_user and require_admin dependencies
│   │   ├── create_admin.py         # CLI tool to create/promote an admin account
│   │   ├── seed_data.py            # Idempotent CLI script to seed future sample events
│   │   └── routers/
│   │       ├── auth.py             # /api/auth/* endpoints
│   │       ├── events.py           # /api/events/* endpoints
│   │       └── bookings.py         # /api/bookings/* endpoints
│   └── tests/
│       ├── conftest.py             # Isolated per-test SQLite fixtures and auth headers
│       ├── test_auth.py            # Authentication, JWT, password, and admin tests
│       ├── test_events.py          # Event CRUD, upcoming listing, search, soft-delete tests
│       ├── test_bookings.py        # Booking, cancellation, add-seats, concurrency tests
│       └── test_edge_cases.py      # Seeding, invalid date ranges, 404 & admin CLI edge cases
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js              # Vite + Tailwind CSS + /api proxy + Vitest config
│   └── src/
│       ├── App.jsx                 # Route definitions
│       ├── api/client.js           # Fetch API client wrapper
│       ├── context/AuthContext.jsx # JWT session and user state management
│       ├── components/             # Navbar, ProtectedRoute, ConfirmDialog
│       ├── pages/                  # Login, Register, EventsDashboard, MyBookings, AdminDashboard
│       ├── utils/format.js         # Currency and date/time formatting helpers
│       └── test/App.test.jsx       # Frontend workflow tests
├── prompts/                        # Reserved for complete exported AI conversation logs
├── reports/                        # Generated backend/frontend test and coverage reports
└── screenshots/                    # Captured application UI screenshots
```

---

## Database Design

All timestamps are normalized to UTC via `UTCDateTime` (`backend/app/models.py`), and monetary values are stored using `Numeric(10, 2)` and calculated with `Decimal` (`ROUND_HALF_UP`). SQLite enforces `PRAGMA foreign_keys=ON`.

| Table | Key Columns | Constraints & Indexes |
|---|---|---|
| `users` | `id`, `name`, `email`, `password_hash`, `role`, `created_at` | `email` unique + indexed; `role IN ('user', 'admin')` |
| `events` | `id`, `event_code`, `name`, `venue`, `category`, `event_datetime`, `ticket_price`, `available_seats`, `is_deleted`, `deleted_at` | `event_code` unique + indexed; indexes on `name`, `venue`, `category`, `event_datetime`, `is_deleted`; `ticket_price >= 0`, `available_seats >= 0` |
| `bookings` | `id`, `user_id`, `event_id`, `num_tickets`, `total_price`, `booking_datetime`, `status` | `user_id` FK (`users.id`, `ON DELETE RESTRICT`), `event_id` FK (`events.id`, `ON DELETE RESTRICT`); `num_tickets >= 1`, `total_price >= 0`, `status IN ('confirmed', 'cancelled')` |

### Soft-Delete Policy for Events
When an admin deletes an event (`DELETE /api/events/:id`), EventHub sets `is_deleted = True` and records `deleted_at` rather than physically removing the row. Deleted events are excluded from upcoming listings, search, updates, seat additions, and new bookings, while **all historical booking records and their associated event details remain permanently intact** in `GET /api/bookings/me`.

---

## Installation Prerequisites

- **Python** 3.10+ (verified with Python 3.14.0)
- **Node.js** 18+ and **npm** (verified with Node.js v24.14.0 and npm 11.9.0)
- **Git** (verified with Git 2.53.0)

---

## Setup Instructions

### 1. Environment Variables

Copy the example environment file before running the application locally:

```powershell
Copy-Item .env.example .env
```

Environment variables in `.env.example`:
- `DATABASE_URL`: SQLite connection URL (default: `sqlite:///./eventhub.db`)
- `JWT_SECRET_KEY`: Secret key used to sign JWTs (**replace with a strong random secret before production or deployment**)
- `JWT_ALGORITHM`: Signing algorithm (default: `HS256`)
- `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`: Token lifetime in minutes (default: `60`)
- `CORS_ORIGINS`: Comma-separated allowed frontend origins (default: `http://localhost:5173,http://127.0.0.1:5173`)
- `VITE_API_BASE_URL`: Optional frontend API base URL override (default in Vite dev mode uses `/api` proxy)

### 2. Backend Setup & Run

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Backend API docs will be available at `http://127.0.0.1:8000/docs`.

### 3. Admin Creation (Documented Secure CLI)

Public registration (`POST /api/auth/register`) always assigns `role = "user"`. To create an admin user from the `backend/` folder:

```powershell
.\.venv\Scripts\python.exe -m app.create_admin --name "Admin Name" --email "admin@example.com"
```

*(You will be securely prompted for a password of at least 8 characters. Alternatively, `--password "..."` may be passed in automated scripts.)*

### 4. Optional Sample Data Seeding

From the `backend/` folder, seed 6 upcoming sample events idempotently:

```powershell
.\.venv\Scripts\python.exe -m app.seed_data
```

### 5. Frontend Setup & Run

In a second terminal from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` (or `http://localhost:5173`) in your browser.

To build the frontend for production:

```powershell
cd frontend
npm run build
```

---

## API Endpoint Documentation

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a standard user (`role` is always `"user"`) |
| `POST` | `/api/auth/login` | Public | Authenticate user and return JWT `access_token` |
| `GET` | `/api/auth/me` | Authenticated | Return current authenticated user profile |
| `POST` | `/api/events` | Admin only | Create a new event (rejects duplicate `event_code` with `409`) |
| `GET` | `/api/events` | Authenticated | List upcoming active events (admins may pass `?include_past=true`) |
| `GET` | `/api/events/search` | Authenticated | Filter upcoming events by `name`, `venue`, `category`, `start_date`, `end_date`, `min_price`, `max_price` |
| `PUT` | `/api/events/:id` | Admin only | Update event details (rejects duplicate `event_code` with `409`) |
| `DELETE` | `/api/events/:id` | Admin only | Soft-delete an event while preserving booking history |
| `POST` | `/api/events/:id/book` | Authenticated | Atomically book `num_tickets` (`>= 1` whole number) for an upcoming event |
| `POST` | `/api/events/:id/add-seats` | Admin only | Atomically add `seats` (`>= 1` whole number) to an active event |
| `GET` | `/api/bookings/me` | Authenticated | List only the logged-in user's confirmed and cancelled bookings |
| `POST` | `/api/bookings/:id/cancel` | Booking owner only | Cancel a confirmed booking before the event starts and restore seats |
| `GET` | `/api/health` | Public | Health check endpoint (`{"status": "ok"}`) |

---

## Business Rules Enforced

1. Public registration cannot assign `admin` role.
2. Duplicate `event_code` values are rejected case-insensitively on both creation and update (`409 Conflict`).
3. Ticket counts and added seat counts must be whole numbers `>= 1` (`0`, negative numbers, floats, booleans, and non-numeric values are rejected with `422`).
4. Ticket count cannot exceed `available_seats`, and invalid requests never modify `available_seats`.
5. Past or already-started events cannot be booked (`400 Bad Request`).
6. Bookings execute with atomic conditional SQL `UPDATE` statements (`WHERE available_seats >= num_tickets`) and SQLite write-lock busy timeout to prevent concurrent overbooking and negative seat counts.
7. `total_price` is locked at booking time (`ticket_price * num_tickets`); later event price updates do not alter historical bookings.
8. Only the booking owner can cancel their booking (`403` for other users), only before the event starts (`400` after start), and double cancellation is rejected (`409`).
9. Cancellation restores `available_seats` atomically and keeps the cancelled booking in `bookings` history.
10. Only admins can create, update, delete events, or add seats (`403` for non-admin users).

---

## Testing Instructions

### Run Backend Tests & Coverage

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
```

### Run Frontend Workflow Tests

```powershell
cd frontend
npm test
```

---

## Actual Test Results & Coverage

All results below were directly observed from running the test suites and build after the final code edits:

- **Backend (`pytest`):** **29 passed, 0 failed** (`43.81s`), using isolated per-test SQLite databases (`tmp_path`).
  - **Measured Backend Coverage:** **93%** (`509` statements, `36` missed) — see [`reports/backend-test-report.txt`](reports/backend-test-report.txt), [`reports/backend-junit.xml`](reports/backend-junit.xml), and [`reports/backend-coverage.xml`](reports/backend-coverage.xml).
- **Frontend (`vitest`):** **4 passed, 0 failed** (`12.31s`) covering registration validation & submission, login + event search + booking price preview + seat update, booking history + owner cancellation dialog, and admin seat addition + event deletion — see [`reports/frontend-test-report.txt`](reports/frontend-test-report.txt).
- **Frontend Production Build (`vite build`):** Passed cleanly (`dist/index.html`, CSS, and JS bundles generated).
- **Persistence Across Server Restart:** Verified via live `uvicorn` process start -> event/booking creation -> server termination -> server restart against the same SQLite file -> confirmed reduced seats & booking persisted -> cancellation persisted with restored seats.
- **End-to-End Browser Verification:** Verified against the live React + FastAPI servers (`http://127.0.0.1:5173`) covering user registration, login, search filtering, ticket booking with seat decrement, cancellation with seat restoration, admin login & seat addition, and mobile responsiveness (`390x844`) with zero console errors.

---

## Application Screenshots

- **Desktop Events Dashboard:** [`screenshots/events-dashboard.png`](screenshots/events-dashboard.png)
- **Admin Dashboard:** [`screenshots/admin-dashboard.png`](screenshots/admin-dashboard.png)
- **Mobile Responsive View (`390x844`):** [`screenshots/mobile-events-dashboard.png`](screenshots/mobile-events-dashboard.png)

---

## Known Limitations

- **SQLite Concurrency Ceiling:** SQLite serializes writes at the database file level, which is well-suited for local and moderate traffic (with `PRAGMA busy_timeout=5000`), while high-throughput multi-instance production deployments would benefit from PostgreSQL with row-level `SELECT ... FOR UPDATE`.
- **Single-Page Search Reload:** Event search fetches fresh matching results from the backend on form submit (`Search` / `Reset`) rather than debouncing on every keystroke.
- **No Email Delivery / Payment Gateway:** Account registration and ticket booking do not send real confirmation emails or process real payment transactions (out of scope for this assessment).

---

## My AI Usage

- **Tools Used:**
  - **ChatGPT:** Used by the candidate during initial planning and to structure the assessment requirements, phase plan, and TDD checklists into prompts.
  - **Google Antigravity:** Used to execute project setup, write failing tests first (TDD Red), implement the FastAPI backend and SQLAlchemy models (TDD Green), build the React + Tailwind CSS frontend, run backend/frontend tests, verify SQLite restart persistence and browser workflows, generate test reports, and draft documentation.
- **How AI Assisted Coding, Testing, Debugging, and Documentation:**
  - Helped scaffold the project structure, design the `User`, `Event`, and `Booking` models with UTC datetime handling and `Decimal` monetary arithmetic, and implement atomic conditional SQL updates for concurrent booking safety.
  - Wrote isolated Pytest tests (`test_auth.py`, `test_events.py`, `test_bookings.py`, `test_edge_cases.py`) and Vitest + React Testing Library workflow tests (`App.test.jsx`), diagnosing issues such as `.local` email domain validation in `email-validator` and duplicate text matches in frontend test queries.
  - Generated initial README documentation and organized test outputs under `reports/`.
- **How AI Impacted the Workflow:**
  - Enabled rapid iteration through strict Red-Green-Refactor TDD cycles with frequent Git commits and immediate verification of every business rule, UI flow, and edge case.
- **What Was Reviewed and Verified by the Candidate:**
  - *- I personally ran the frontend and backend servers on my local machine.
- I manually verified user registration, login, upcoming events, ticket booking, booking history, and ticket cancellation.
- I encountered a backend connection issue and resolved it by restarting the backend server. I also loaded six sample events into the database using the seed script.
- I reviewed the reported automated test results: 29 passing backend tests, 4 passing frontend tests, and 93% backend code coverage.
- AI assisted me with project planning, implementation, testing, debugging, and documentation. This project helped me understand the full-stack development workflow and the importance of testing AI-generated functionality.
