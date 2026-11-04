import { API_BASE_URL } from "./config";

export const API_ERROR_EVENT = "api-error";
// Fired with the number of reads still on their way, for the loading bar.
export const API_ACTIVITY_EVENT = "api-activity";
// Fired when the server says this person must choose a new password before anything else.
export const PASSWORD_CHANGE_EVENT = "password-change-required";
// Fired when the server says this person's role needs two-step sign-in set up first.
export const MFA_SETUP_EVENT = "mfa-setup-required";
let readsInFlight = 0;

function trackRead(change: number) {
  readsInFlight = Math.max(0, readsInFlight + change);
  window.dispatchEvent(new CustomEvent(API_ACTIVITY_EVENT, { detail: readsInFlight }));
}

/**
 * Calls the API with the login token.
 *
 * When the server fails (5xx) or cannot be reached, this announces it with an
 * API_ERROR_EVENT, which the app shows as a banner, and hands the page the same safe
 * empty answer it got before: [] for reads, { success: false } for writes. Pages keep
 * working instead of crashing, and the user is told the data may be incomplete.
 */
export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers || {});
  const token = localStorage.getItem("token");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const isRead = !options.method || options.method.toUpperCase() === "GET";
  let response: Response;
  if (isRead) trackRead(1);
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    return failed(options, 503, "Can't reach the clinic server. Check your connection and try again.");
  } finally {
    if (isRead) trackRead(-1);
  }

  // A session in use is re-signed now and then (backend/auth.py), so it does not time out
  // while someone works. Ignored once signed out, so a late reply can't sign them back in.
  const fresh = response.headers.get("X-Healix-Token");
  if (fresh && localStorage.getItem("token")) localStorage.setItem("token", fresh);

  if (response.status === 403) {
    const body = await response.clone().json().catch(() => null);
    if (body?.code === "password_change_required") window.dispatchEvent(new Event(PASSWORD_CHANGE_EVENT));
    if (body?.code === "mfa_setup_required") window.dispatchEvent(new Event(MFA_SETUP_EVENT));
  }

  if (response.status === 401 && path !== "/validateuser") {
    localStorage.removeItem("token");
    localStorage.setItem("loggedIn", "false");
    window.dispatchEvent(new Event("auth-expired"));
  }

  if (response.status >= 500) {
    const body = await response.json().catch(() => ({}));
    return failed(options, response.status, body.error || "The clinic server had a problem. Please try again.");
  }

  return response;
}

/** Tells the server this session is still in use, without the loading bar or error banner. */
export function keepAlive() {
  const token = localStorage.getItem("token");
  if (!token) return;
  fetch(`${API_BASE_URL}/me`, { headers: { Authorization: `Bearer ${token}` } })
    .then(response => {
      const fresh = response.headers.get("X-Healix-Token");
      if (fresh && localStorage.getItem("token")) localStorage.setItem("token", fresh);
      if (response.status === 401) window.dispatchEvent(new Event("auth-expired"));
    })
    .catch(() => { /* offline for now; the next request will say so */ });
}

function failed(options: RequestInit, status: number, message: string): Response {
  window.dispatchEvent(new CustomEvent(API_ERROR_EVENT, { detail: message }));
  const isRead = !options.method || options.method.toUpperCase() === "GET";
  const body = isRead ? [] : { success: false, error: message };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
