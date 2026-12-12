import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Edit3, Plus, PlusCircle, Trash2, X } from "lucide-react";
import { eventsApi } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import { formatCurrency, formatDateTime, toLocalDateTimeInput } from "../utils/format";

const EMPTY_FORM = {
  event_code: "",
  name: "",
  venue: "",
  category: "",
  event_datetime: "",
  ticket_price: "",
  available_seats: "",
};

export default function AdminDashboardPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [formMode, setFormMode] = useState(null); // null | "create" | "edit"
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [formBusy, setFormBusy] = useState(false);

  const [seatTarget, setSeatTarget] = useState(null);
  const [seatIncrement, setSeatIncrement] = useState("10");
  const [seatError, setSeatError] = useState("");
  const [seatBusy, setSeatBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await eventsApi.list(true);
      setEvents(data);
    } catch (err) {
      setError(err.message || "Failed to load events.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const openCreateForm = () => {
    setFormMode("create");
    setEditingId(null);
    setFormData(EMPTY_FORM);
    setFormError("");
  };

  const openEditForm = (evt) => {
    setFormMode("edit");
    setEditingId(evt.id);
    setFormData({
      event_code: evt.event_code,
      name: evt.name,
      venue: evt.venue,
      category: evt.category,
      event_datetime: toLocalDateTimeInput(evt.event_datetime),
      ticket_price: String(evt.ticket_price),
      available_seats: String(evt.available_seats),
    });
    setFormError("");
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    setFormError("");
    setFeedback("");

    if (
      !formData.event_code.trim() ||
      !formData.name.trim() ||
      !formData.venue.trim() ||
      !formData.category.trim() ||
      !formData.event_datetime
    ) {
      setFormError("All event text fields and date/time are required.");
      return;
    }

    const price = Number(formData.ticket_price);
    const seats = Number(formData.available_seats);
    if (Number.isNaN(price) || price < 0) {
      setFormError("Ticket price must be 0 or greater.");
      return;
    }
    if (!Number.isInteger(seats) || seats < 0) {
      setFormError("Available seats must be a non-negative whole number.");
      return;
    }

    const payload = {
      event_code: formData.event_code.trim(),
      name: formData.name.trim(),
      venue: formData.venue.trim(),
      category: formData.category.trim(),
      event_datetime: new Date(formData.event_datetime).toISOString(),
      ticket_price: price,
      available_seats: seats,
    };

    setFormBusy(true);
    try {
      if (formMode === "create") {
        const created = await eventsApi.create(payload);
        setEvents((prev) => [...prev, created]);
        setFeedback(`Created event "${created.name}" (${created.event_code}).`);
      } else {
        const updated = await eventsApi.update(editingId, payload);
        setEvents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setFeedback(`Updated event "${updated.name}" (${updated.event_code}).`);
      }
      setFormMode(null);
    } catch (err) {
      setFormError(err.message || "Unable to save event.");
    } finally {
      setFormBusy(false);
    }
  };

  const handleAddSeatsSubmit = async (e) => {
    e.preventDefault();
    if (!seatTarget) return;
    setSeatError("");
    setFeedback("");

    const seatsNum = Number(seatIncrement);
    if (!Number.isInteger(seatsNum) || seatsNum < 1) {
      setSeatError("Please enter a positive whole number of seats to add.");
      return;
    }

    setSeatBusy(true);
    try {
      const updated = await eventsApi.addSeats(seatTarget.id, seatsNum);
      setEvents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedback(`Added ${seatsNum} seat(s) to "${updated.name}".`);
      setSeatTarget(null);
    } catch (err) {
      setSeatError(err.message || "Failed to add seats.");
    } finally {
      setSeatBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setError("");
    setFeedback("");
    try {
      await eventsApi.remove(deleteTarget.id);
      setEvents((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setFeedback(`Deleted event "${deleteTarget.name}" (historical bookings preserved).`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message || "Failed to delete event.");
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create, update, add seats to, or remove events across EventHub.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Create Event
        </button>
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
          className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-800">No events found</p>
          <p className="mt-1 text-sm text-slate-600">
            Click &ldquo;Create Event&rdquo; to publish your first event.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Event</th>
                  <th className="px-4 py-3.5">Venue & Category</th>
                  <th className="px-4 py-3.5">Date & Time</th>
                  <th className="px-4 py-3.5">Price</th>
                  <th className="px-4 py-3.5">Seats</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => {
                  const isPast = new Date(evt.event_datetime) <= new Date();
                  return (
                    <tr key={evt.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-4">
                        <p className="font-mono text-xs font-semibold text-indigo-600">
                          {evt.event_code}
                        </p>
                        <p className="font-semibold text-slate-900">{evt.name}</p>
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        <p>{evt.venue}</p>
                        <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {evt.category}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        <p>{formatDateTime(evt.event_datetime)}</p>
                        {isPast && (
                          <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                            Started / Past
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 font-semibold text-slate-900">
                        {formatCurrency(evt.ticket_price)}
                      </td>
                      <td className="px-4 py-4 font-semibold text-slate-900">
                        {evt.available_seats}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSeatTarget(evt);
                              setSeatIncrement("10");
                              setSeatError("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <PlusCircle className="h-3.5 w-3.5" />
                            Add Seats
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(evt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(evt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-form-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="event-form-title" className="text-xl font-bold text-slate-900">
                {formMode === "create" ? "Create New Event" : "Update Event"}
              </h2>
              <button
                type="button"
                aria-label="Close event form"
                onClick={() => setFormMode(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveEvent} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="evt-code" className="mb-1 block text-xs font-medium text-slate-700">
                    Event Code
                  </label>
                  <input
                    id="evt-code"
                    type="text"
                    required
                    value={formData.event_code}
                    onChange={(e) => setFormData((p) => ({ ...p, event_code: e.target.value }))}
                    placeholder="EH-2026"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label htmlFor="evt-category" className="mb-1 block text-xs font-medium text-slate-700">
                    Category
                  </label>
                  <input
                    id="evt-category"
                    type="text"
                    required
                    value={formData.category}
                    onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
                    placeholder="Music, Technology..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="evt-name" className="mb-1 block text-xs font-medium text-slate-700">
                  Event Name
                </label>
                <input
                  id="evt-name"
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Summer Indie Music Fest"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label htmlFor="evt-venue" className="mb-1 block text-xs font-medium text-slate-700">
                  Venue
                </label>
                <input
                  id="evt-venue"
                  type="text"
                  required
                  value={formData.venue}
                  onChange={(e) => setFormData((p) => ({ ...p, venue: e.target.value }))}
                  placeholder="Skyline Arena"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label htmlFor="evt-datetime" className="mb-1 block text-xs font-medium text-slate-700">
                  Date & Time
                </label>
                <input
                  id="evt-datetime"
                  type="datetime-local"
                  required
                  value={formData.event_datetime}
                  onChange={(e) => setFormData((p) => ({ ...p, event_datetime: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="evt-price" className="mb-1 block text-xs font-medium text-slate-700">
                    Ticket Price ($)
                  </label>
                  <input
                    id="evt-price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={formData.ticket_price}
                    onChange={(e) => setFormData((p) => ({ ...p, ticket_price: e.target.value }))}
                    placeholder="49.99"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label htmlFor="evt-seats" className="mb-1 block text-xs font-medium text-slate-700">
                    Available Seats
                  </label>
                  <input
                    id="evt-seats"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={formData.available_seats}
                    onChange={(e) => setFormData((p) => ({ ...p, available_seats: e.target.value }))}
                    placeholder="100"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setFormMode(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                >
                  {formBusy ? "Saving..." : formMode === "create" ? "Create Event" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {seatTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-seats-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="add-seats-title" className="text-lg font-bold text-slate-900">
              Add Seats: {seatTarget.name}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Current available seats: {seatTarget.available_seats}
            </p>

            {seatError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {seatError}
              </div>
            )}

            <form onSubmit={handleAddSeatsSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="add-seats-input" className="mb-1 block text-sm font-medium text-slate-700">
                  Seats to Add
                </label>
                <input
                  id="add-seats-input"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={seatIncrement}
                  onChange={(e) => setSeatIncrement(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSeatTarget(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={seatBusy}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {seatBusy ? "Adding..." : "Add Seats"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this event?"
        message={
          deleteTarget
            ? `Deleting "${deleteTarget.name}" (${deleteTarget.event_code}) removes it from upcoming event listings while preserving all historical booking records.`
            : ""
        }
        confirmLabel="Delete Event"
        busy={deleteBusy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
