/*
 * /api/* : passes each request on to the Healix API (the Flask server) and its answer back.
 *
 * Going through the app's own address means the session cookie belongs to the app's own
 * site, so it can be HttpOnly and SameSite=Strict, out of reach of page scripts and of
 * other sites. It also means the browser never talks to the API directly.
 *
 * Server settings (Vercel project settings, or the shell for `npm run dev`):
 *   HEALIX_API_URL       where the API is, e.g. http://127.0.0.1:5000
 *   HEALIX_PROXY_SECRET  the same value as on the API; it then refuses anyone but this proxy
 *   HEALIX_CLIENT_IP_HEADER  the header that holds the visitor's address and that the host
 *                        always sets itself. On Render that is cf-connecting-ip: a visitor can
 *                        put anything first in x-forwarded-for there. Not needed on Vercel.
 */
import type { Route } from "./+types/api";

const API_URL = (process.env.HEALIX_API_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const PROXY_SECRET = process.env.HEALIX_PROXY_SECRET || "";
const CLIENT_IP_HEADER = process.env.HEALIX_CLIENT_IP_HEADER || "";

const REQUEST_HEADERS = ["accept", "content-type", "cookie", "user-agent", "x-healix-csrf"];
const RESPONSE_HEADERS = ["cache-control", "content-disposition", "content-type", "retry-after", "x-content-type-options"];

async function forward(request: Request, path: string) {
  const incoming = new URL(request.url);
  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (PROXY_SECRET) {
    headers.set("X-Healix-Proxy", PROXY_SECRET);
    // The visitor's address, for the login throttle and audit log. Vercel puts it first.
    const client = (CLIENT_IP_HEADER
      ? request.headers.get(CLIENT_IP_HEADER) || ""
      : request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || ""
    ).split(",")[0].trim();
    if (client) headers.set("X-Healix-Client-IP", client);
  }

  const hasBody = !["GET", "HEAD"].includes(request.method);
  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/${path}${incoming.search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return Response.json({ error: "Can't reach the clinic server. Please try again." }, { status: 503 });
  }

  const out = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
  // Patient data must not sit in browser or shared caches.
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export function loader({ request, params }: Route.LoaderArgs) {
  return forward(request, params["*"] ?? "");
}

export function action({ request, params }: Route.ActionArgs) {
  return forward(request, params["*"] ?? "");
}
