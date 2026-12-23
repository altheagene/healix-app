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
 *   HEALIX_DEMO_URL      where the demo is (backend/demo_app.py), a separate server with
 *                        made-up records. A visitor who starts one goes there until they leave.
 */
import type { Route } from "./+types/api";

const API_URL = (process.env.HEALIX_API_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const DEMO_URL = (process.env.HEALIX_DEMO_URL || "http://127.0.0.1:5001").replace(/\/$/, "");
const PROXY_SECRET = process.env.HEALIX_PROXY_SECRET || "";
const CLIENT_IP_HEADER = process.env.HEALIX_CLIENT_IP_HEADER || "";

const REQUEST_HEADERS = ["accept", "content-type", "cookie", "user-agent", "x-healix-csrf"];
const RESPONSE_HEADERS = ["cache-control", "content-disposition", "content-type", "retry-after", "x-content-type-options"];

// The demo's own cookies, set by backend/demo_app.py.
const DEMO_COOKIES = ["healix_demo", "healix_demo_session"];
// Signing in always means the real clinic, even in the middle of a demo.
const SIGN_IN = ["validateuser", "verifymfa"];

/** The demo's cookies and nothing else, so a real session is never sent to it. */
function demoCookies(request: Request) {
  return (request.headers.get("cookie") || "").split(";").map(part => part.trim())
    .filter(part => DEMO_COOKIES.includes(part.split("=")[0])).join("; ");
}

async function forward(request: Request, path: string) {
  const incoming = new URL(request.url);
  const headers = new Headers();
  const signingIn = SIGN_IN.includes(path);
  const cookies = demoCookies(request);
  const demo = !signingIn && (path.startsWith("demo/") || cookies.includes("healix_demo="));
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (demo) headers.set("cookie", cookies);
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
    upstream = await fetch(`${demo ? DEMO_URL : API_URL}/${path}${incoming.search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    const error = demo ? "The demo isn't available right now. Please try again later." : "Can't reach the clinic server. Please try again.";
    return Response.json({ error }, { status: 503 });
  }

  const out = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
  if (signingIn && cookies) {
    for (const name of DEMO_COOKIES) out.append("set-cookie", `${name}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`);
  }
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
