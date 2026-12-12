const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export function getStoredToken() {
  return localStorage.getItem("eventhub_token");
}

function extractErrorMessage(data, fallbackStatus) {
  if (!data) {
    return `Request failed with status ${fallbackStatus}`;
  }
  if (typeof data.detail === "string") {
    return data.detail;
  }
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((err) => err.msg || JSON.stringify(err))
      .join(" ");
  }
  return `Request failed with status ${fallbackStatus}`;
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const error = new Error(extractErrorMessage(data, response.status));
    error.status = response.status;
    throw error;
  }

  return data;
}

export const authApi = {
  register: (payload) =>
    apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload) =>
    apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest("/auth/me"),
};

export const eventsApi = {
  list: (includePast = false) =>
    apiRequest(`/events${includePast ? "?include_past=true" : ""}`),
  search: (filters) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== "" && value !== null && value !== undefined) {
        params.set(key, String(value));
      }
    });
    const qs = params.toString();
    return apiRequest(`/events/search${qs ? `?${qs}` : ""}`);
  },
  create: (payload) =>
    apiRequest("/events", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id, payload) =>
    apiRequest(`/events/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id) =>
    apiRequest(`/events/${id}`, {
      method: "DELETE",
    }),
  book: (id, numTickets) =>
    apiRequest(`/events/${id}/book`, {
      method: "POST",
      body: JSON.stringify({ num_tickets: numTickets }),
    }),
  addSeats: (id, seats) =>
    apiRequest(`/events/${id}/add-seats`, {
      method: "POST",
      body: JSON.stringify({ seats }),
    }),
};

export const bookingsApi = {
  myBookings: () => apiRequest("/bookings/me"),
  cancel: (id) =>
    apiRequest(`/bookings/${id}/cancel`, {
      method: "POST",
    }),
};
