import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";

function renderApp(initialRoute = "/login") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

function mockFetchSequence(handlers) {
  const fn = vi.fn(async (url, options = {}) => {
    for (const handler of handlers) {
      if (handler.match(url, options)) {
        return {
          ok: handler.status >= 200 && handler.status < 300,
          status: handler.status,
          headers: { get: () => "application/json" },
          json: async () => handler.body,
        };
      }
    }
    return {
      ok: false,
      status: 404,
      headers: { get: () => "application/json" },
      json: async () => ({ detail: `Unhandled request: ${url}` }),
    };
  });
  globalThis.fetch = fn;
  return fn;
}

describe("EventHub Frontend Workflows", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("validates and submits user registration", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetchSequence([
      {
        match: (url, opts) => url.endsWith("/auth/register") && opts.method === "POST",
        status: 201,
        body: { id: 1, name: "Jane Doe", email: "jane@example.com", role: "user" },
      },
    ]);

    renderApp("/register");

    await user.type(screen.getByLabelText(/full name/i), "Jane Doe");
    await user.type(screen.getByLabelText(/email address/i), "jane@example.com");
    await user.type(screen.getByLabelText(/password/i), "short");
    await user.click(screen.getByRole("button", { name: /register/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/at least 8 characters/i);

    await user.clear(screen.getByLabelText(/password/i));
    await user.type(screen.getByLabelText(/password/i), "StrongPass123");
    await user.click(screen.getByRole("button", { name: /register/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/account created successfully/i);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("logs in, searches events, previews price, and books tickets", async () => {
    const user = userEvent.setup();
    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString();
    const eventsList = [
      {
        id: 10,
        event_code: "JAZZ-10",
        name: "Jazz Night Live",
        venue: "Blue Note Hall",
        category: "Music",
        event_datetime: futureDate,
        ticket_price: 40.0,
        available_seats: 12,
      },
      {
        id: 11,
        event_code: "SOLD-11",
        name: "Sold Out Tech Conf",
        venue: "Main Arena",
        category: "Technology",
        event_datetime: futureDate,
        ticket_price: 90.0,
        available_seats: 0,
      },
    ];

    mockFetchSequence([
      {
        match: (url, opts) => url.endsWith("/auth/login") && opts.method === "POST",
        status: 200,
        body: {
          access_token: "fake-jwt-token",
          token_type: "bearer",
          user: { id: 2, name: "Alice", email: "alice@example.com", role: "user" },
        },
      },
      {
        match: (url) => url.endsWith("/auth/me"),
        status: 200,
        body: { id: 2, name: "Alice", email: "alice@example.com", role: "user" },
      },
      {
        match: (url) => url.endsWith("/events"),
        status: 200,
        body: eventsList,
      },
      {
        match: (url) => url.includes("/events/search?name=Jazz"),
        status: 200,
        body: [eventsList[0]],
      },
      {
        match: (url, opts) => url.endsWith("/events/10/book") && opts.method === "POST",
        status: 201,
        body: {
          id: 501,
          user_id: 2,
          event_id: 10,
          num_tickets: 3,
          total_price: 120.0,
          booking_datetime: new Date().toISOString(),
          status: "confirmed",
          event: { ...eventsList[0], available_seats: 9 },
        },
      },
    ]);

    renderApp("/login");

    await user.type(screen.getByLabelText(/email address/i), "alice@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Jazz Night Live")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /sold out/i })).toBeDisabled();

    await user.type(screen.getByLabelText(/event name/i), "Jazz");
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    await waitFor(() => {
      expect(screen.queryByText("Sold Out Tech Conf")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /book tickets/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("$40.00")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /increase tickets/i }));
    await user.click(within(dialog).getByRole("button", { name: /increase tickets/i }));
    expect(within(dialog).getByText("$120.00")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /confirm booking/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/booking #501 confirmed/i);
    });
    expect(screen.getByText("9")).toBeInTheDocument();
  });

  it("displays user bookings and cancels a confirmed upcoming booking with confirmation", async () => {
    const user = userEvent.setup();
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString();
    const pastDate = new Date(Date.now() - 2 * 86400000).toISOString();

    localStorage.setItem("eventhub_token", "valid-token");
    localStorage.setItem(
      "eventhub_user",
      JSON.stringify({ id: 2, name: "Alice", email: "alice@example.com", role: "user" })
    );

    const upcomingBooking = {
      id: 77,
      user_id: 2,
      event_id: 10,
      num_tickets: 2,
      total_price: 80.0,
      booking_datetime: new Date().toISOString(),
      status: "confirmed",
      event: {
        id: 10,
        event_code: "FUT-10",
        name: "Future Symphony",
        venue: "Concert Hall",
        category: "Music",
        event_datetime: futureDate,
        ticket_price: 40.0,
        available_seats: 18,
      },
    };

    const pastBooking = {
      id: 78,
      user_id: 2,
      event_id: 12,
      num_tickets: 1,
      total_price: 25.0,
      booking_datetime: pastDate,
      status: "confirmed",
      event: {
        id: 12,
        event_code: "PAST-12",
        name: "Old Meetup",
        venue: "Hall B",
        category: "Tech",
        event_datetime: pastDate,
        ticket_price: 25.0,
        available_seats: 5,
      },
    };

    mockFetchSequence([
      {
        match: (url) => url.endsWith("/auth/me"),
        status: 200,
        body: { id: 2, name: "Alice", email: "alice@example.com", role: "user" },
      },
      {
        match: (url) => url.endsWith("/bookings/me"),
        status: 200,
        body: [upcomingBooking, pastBooking],
      },
      {
        match: (url, opts) => url.endsWith("/bookings/77/cancel") && opts.method === "POST",
        status: 200,
        body: { ...upcomingBooking, status: "cancelled" },
      },
    ]);

    renderApp("/bookings");

    await waitFor(() => {
      expect(screen.getByText("Future Symphony")).toBeInTheDocument();
      expect(screen.getByText("Old Meetup")).toBeInTheDocument();
    });

    // Only the future confirmed booking shows a Cancel Booking button
    const cancelButtons = screen.getAllByRole("button", { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /yes, cancel booking/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/booking #77.*cancelled/i);
    });
    expect(screen.queryByRole("button", { name: /cancel booking/i })).not.toBeInTheDocument();
  });

  it("allows admins to create, add seats, and delete events", async () => {
    const user = userEvent.setup();
    const futureDate = new Date(Date.now() + 10 * 86400000).toISOString();

    localStorage.setItem("eventhub_token", "admin-token");
    localStorage.setItem(
      "eventhub_user",
      JSON.stringify({ id: 1, name: "Admin", email: "admin@example.com", role: "admin" })
    );

    const initialEvent = {
      id: 30,
      event_code: "ADM-30",
      name: "Admin Gala",
      venue: "City Hall",
      category: "Business",
      event_datetime: futureDate,
      ticket_price: 55.0,
      available_seats: 20,
    };

    mockFetchSequence([
      {
        match: (url) => url.endsWith("/auth/me"),
        status: 200,
        body: { id: 1, name: "Admin", email: "admin@example.com", role: "admin" },
      },
      {
        match: (url) => url.includes("/events?include_past=true"),
        status: 200,
        body: [initialEvent],
      },
      {
        match: (url, opts) => url.endsWith("/events/30/add-seats") && opts.method === "POST",
        status: 200,
        body: { ...initialEvent, available_seats: 30 },
      },
      {
        match: (url, opts) => url.endsWith("/events/30") && opts.method === "DELETE",
        status: 200,
        body: { detail: "Event deleted successfully." },
      },
    ]);

    renderApp("/admin");

    await waitFor(() => {
      expect(screen.getByText("Admin Gala")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /add seats/i }));
    const addDialog = screen.getByRole("dialog");
    await user.click(within(addDialog).getByRole("button", { name: /^add seats$/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/added 10 seat/i);
    });

    await user.click(screen.getByRole("button", { name: /delete/i }));
    const delDialog = screen.getByRole("dialog");
    await user.click(within(delDialog).getByRole("button", { name: /delete event/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/deleted event/i);
    });
    expect(screen.queryByText("Admin Gala")).not.toBeInTheDocument();
  });
});
