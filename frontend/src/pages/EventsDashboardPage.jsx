import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  SlidersHorizontal,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { eventsApi } from "../api/client";
import { formatCurrency, formatEventDate, formatEventTime } from "../utils/format";

const INITIAL_FILTERS = {
  name: "",
  venue: "",
  category: "",
  start_date: "",
  end_date: "",
  min_price: "",
  max_price: "",
};

export default function EventsDashboardPage() {
  const [events, setEvents] = useState([]);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookingEvent, setBookingEvent] = useState(null);
  const [ticketQty, setTicketQty] = useState(1);
  const [bookingError, setBookingError] = useState("");
  const [bookingBusy, setBookingBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(null);

  const fetchUpcomingEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await eventsApi.list(false);
      setEvents(data);
    } catch (err) {
      setError(err.message || "Failed to load upcoming events.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUpcomingEvents();
  }, [fetchUpcomingEvents]);

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const hasAnyFilter = Object.values(filters).some((v) => String(v).trim() !== "");
      const data = hasAnyFilter ? await eventsApi.search(filters) : await eventsApi.list(false);
      setEvents(data);
    } catch (err) {
      setError(err.message || "Search failed. Please check your filter values.");
    } finally {
      setLoading(false);
    }
  };

  const handleClearFilters = async () => {
    setFilters(INITIAL_FILTERS);
    await fetchUpcomingEvents();
  };

  const openBookingModal = (evt) => {
    setBookingEvent(evt);
    setTicketQty(1);
    setBookingError("");
  };

  const handleQuantityChange = (rawValue) => {
    if (rawValue === "") {
      setTicketQty("");
      return;
    }
    const parsed = Number(rawValue);
    setTicketQty(parsed);
  };

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (!bookingEvent) return;
    setBookingError("");

    const qty = Number(ticketQty);
    if (!Number.isInteger(qty) || qty < 1) {
      setBookingError("Please enter a whole number of at least 1 ticket.");
      return;
    }
    if (qty > bookingEvent.available_seats) {
      setBookingError(`Only ${bookingEvent.available_seats} seat(s) are currently available.`);
      return;
    }

    setBookingBusy(true);
    try {
      const booking = await eventsApi.book(bookingEvent.id, qty);
      setEvents((prev) =>
        prev.map((item) =>
          item.id === bookingEvent.id
            ? { ...item, available_seats: booking.event.available_seats }
            : item
        )
      );
      setConfirmation(booking);
      setBookingEvent(null);
    } catch (err) {
      setBookingError(err.message || "Could not complete booking.");
    } finally {
      setBookingBusy(false);
    }
  };

  const isStarted = (evt) => new Date(evt.event_datetime) <= new Date();

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Upcoming Events</h1>
          <p className="mt-1 text-sm text-slate-600">
            Discover live experiences and reserve your seats instantly.
          </p>
        </div>
      </div>

      {confirmation && (
        <div
          role="status"
          className="mb-6 flex flex-col justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold">
                Booking #{confirmation.id} confirmed for {confirmation.event.name}!
              </p>
              <p className="text-xs text-emerald-800">
                {confirmation.num_tickets} ticket(s) reserved • Total paid:{" "}
                {formatCurrency(confirmation.total_price)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmation(null)}
            className="self-end rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 sm:self-center"
          >
            Dismiss
          </button>
        </div>
      )}

      <section
        aria-label="Search and filter events"
        className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
          <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
          Search & Filter Events
        </div>
        <form onSubmit={handleSearch} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-name" className="mb-1 block text-xs font-medium text-slate-600">
              Event Name
            </label>
            <input
              id="filter-name"
              type="text"
              value={filters.name}
              onChange={(e) => handleFilterChange("name", e.target.value)}
              placeholder="e.g. Jazz, Tech..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label htmlFor="filter-venue" className="mb-1 block text-xs font-medium text-slate-600">
              Venue
            </label>
            <input
              id="filter-venue"
              type="text"
              value={filters.venue}
              onChange={(e) => handleFilterChange("venue", e.target.value)}
              placeholder="e.g. Amphitheater, Hub"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label htmlFor="filter-category" className="mb-1 block text-xs font-medium text-slate-600">
              Category
            </label>
            <input
              id="filter-category"
              type="text"
              value={filters.category}
              onChange={(e) => handleFilterChange("category", e.target.value)}
              placeholder="e.g. Music, Technology"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="filter-min-price" className="mb-1 block text-xs font-medium text-slate-600">
                Min Price ($)
              </label>
              <input
                id="filter-min-price"
                type="number"
                min="0"
                step="0.01"
                value={filters.min_price}
                onChange={(e) => handleFilterChange("min_price", e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label htmlFor="filter-max-price" className="mb-1 block text-xs font-medium text-slate-600">
                Max Price ($)
              </label>
              <input
                id="filter-max-price"
                type="number"
                min="0"
                step="0.01"
                value={filters.max_price}
                onChange={(e) => handleFilterChange("max_price", e.target.value)}
                placeholder="500"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-start-date" className="mb-1 block text-xs font-medium text-slate-600">
              From Date
            </label>
            <input
              id="filter-start-date"
              type="date"
              value={filters.start_date}
              onChange={(e) => handleFilterChange("start_date", e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label htmlFor="filter-end-date" className="mb-1 block text-xs font-medium text-slate-600">
              To Date
            </label>
            <input
              id="filter-end-date"
              type="date"
              value={filters.end_date}
              onChange={(e) => handleFilterChange("end_date", e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Search className="h-4 w-4" />
              Search
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchUpcomingEvents}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading events">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="h-4 w-24 rounded bg-slate-200" />
              <div className="mt-4 h-6 w-3/4 rounded bg-slate-200" />
              <div className="mt-6 space-y-2">
                <div className="h-4 w-1/2 rounded bg-slate-100" />
                <div className="h-4 w-2/3 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">No upcoming events found</h2>
          <p className="mt-1 text-sm text-slate-600">
            Try adjusting or resetting your search filters, or check back later for new events.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {events.map((evt) => {
            const soldOut = evt.available_seats <= 0;
            const started = isStarted(evt);
            const disabled = soldOut || started;

            return (
              <article
                key={evt.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                      {evt.category}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {evt.event_code}
                    </span>
                  </div>

                  <h2 className="mt-3 text-xl font-bold text-slate-900">{evt.name}</h2>

                  <dl className="mt-4 space-y-2 text-sm text-slate-600">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                      <dd>{evt.venue}</dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
                      <dd>{formatEventDate(evt.event_datetime)}</dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 shrink-0 text-slate-400" />
                      <dd>{formatEventTime(evt.event_datetime)}</dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 shrink-0 text-slate-400" />
                      <dd>
                        {soldOut ? (
                          <span className="font-semibold text-rose-600">Sold Out</span>
                        ) : (
                          <span>
                            <strong className="text-slate-900">{evt.available_seats}</strong> seat(s)
                            available
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-xs text-slate-500">Ticket Price</p>
                    <p className="text-xl font-bold text-slate-900">
                      {formatCurrency(evt.ticket_price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => openBookingModal(evt)}
                    className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {started ? "Event Started" : soldOut ? "Sold Out" : "Book Tickets"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {bookingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs font-semibold text-indigo-600">
                  {bookingEvent.event_code}
                </p>
                <h2 id="booking-modal-title" className="text-xl font-bold text-slate-900">
                  Book Tickets: {bookingEvent.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close booking modal"
                onClick={() => setBookingEvent(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p>
                {bookingEvent.venue} • {formatEventDate(bookingEvent.event_datetime)} at{" "}
                {formatEventTime(bookingEvent.event_datetime)}
              </p>
              <p className="mt-1 font-semibold text-slate-800">
                Available seats: {bookingEvent.available_seats} • Price per ticket:{" "}
                {formatCurrency(bookingEvent.ticket_price)}
              </p>
            </div>

            {bookingError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
              >
                {bookingError}
              </div>
            )}

            <form onSubmit={handleConfirmBooking} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="booking-quantity"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Number of Tickets
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease tickets"
                    onClick={() =>
                      setTicketQty((q) => Math.max(1, (Number.isInteger(Number(q)) ? Number(q) : 1) - 1))
                    }
                    className="h-10 w-10 rounded-xl border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-50"
                  >
                    -
                  </button>
                  <input
                    id="booking-quantity"
                    type="number"
                    min="1"
                    max={bookingEvent.available_seats}
                    step="1"
                    value={ticketQty}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-center text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  <button
                    type="button"
                    aria-label="Increase tickets"
                    onClick={() =>
                      setTicketQty((q) =>
                        Math.min(
                          bookingEvent.available_seats,
                          (Number.isInteger(Number(q)) ? Number(q) : 0) + 1
                        )
                      )
                    }
                    className="h-10 w-10 rounded-xl border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-50"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
                <span className="text-sm font-medium text-indigo-900">Total Price Preview</span>
                <span className="text-xl font-bold text-indigo-700">
                  {formatCurrency(
                    (Number(ticketQty) > 0 ? Number(ticketQty) : 0) * Number(bookingEvent.ticket_price)
                  )}
                </span>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBookingEvent(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                >
                  {bookingBusy ? "Booking..." : "Confirm Booking"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
