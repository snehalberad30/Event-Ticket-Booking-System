import { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, MapPin, Ticket } from "lucide-react";
import { bookingsApi } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import { formatCurrency, formatDateTime } from "../utils/format";

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await bookingsApi.myBookings();
      setBookings(data);
    } catch (err) {
      setError(err.message || "Failed to load your bookings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const canCancelBooking = (booking) => {
    if (booking.status !== "confirmed") return false;
    return new Date(booking.event.event_datetime) > new Date();
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError("");
    setFeedback("");
    try {
      const updated = await bookingsApi.cancel(cancelTarget.id);
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setFeedback(`Booking #${updated.id} for "${updated.event.name}" has been cancelled.`);
      setCancelTarget(null);
    } catch (err) {
      setError(err.message || "Unable to cancel booking.");
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">My Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review your ticket history, total prices locked at booking time, and cancellation options.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="mb-6 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadBookings}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">No bookings yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Head over to the Events page to reserve tickets for an upcoming event.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const isConfirmed = booking.status === "confirmed";
            const allowCancel = canCancelBooking(booking);

            return (
              <article
                key={booking.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        {booking.event.event_code}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                          isConfirmed
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {booking.status}
                      </span>
                      <span className="text-xs text-slate-400">Booking #{booking.id}</span>
                    </div>

                    <h2 className="mt-2 text-xl font-bold text-slate-900">{booking.event.name}</h2>

                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-slate-400" />
                        {booking.event.venue}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-4 w-4 text-slate-400" />
                        Event: {formatDateTime(booking.event.event_datetime)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <p className="text-2xl font-bold text-slate-900">
                      {formatCurrency(booking.total_price)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {booking.num_tickets} ticket(s) • Booked {formatDateTime(booking.booking_datetime)}
                    </p>
                    {allowCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(booking)}
                        className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this booking?"
        message={
          cancelTarget
            ? `Are you sure you want to cancel ${cancelTarget.num_tickets} ticket(s) for "${cancelTarget.event.name}"? The seats will be released back to the event.`
            : ""
        }
        confirmLabel="Yes, Cancel Booking"
        busy={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </main>
  );
}
