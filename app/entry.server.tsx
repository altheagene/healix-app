/*
 * Renders each page on the server, and sets the security headers that go with it.
 *
 * Every page gets a fresh random nonce. React Router stamps it on the few inline scripts
 * it needs to start the page, and the Content Security Policy allows only scripts that
 * carry it, plus the app's own files. Script injected into a page (through a patient's
 * name, say) has no nonce, so the browser refuses to run it.
 */
import { randomBytes } from "node:crypto";
import { handleRequest as renderPage } from "@vercel/react-router/entry.server";
import type { AppLoadContext, EntryContext } from "react-router";

export const streamTimeout = 5_000;

function contentSecurityPolicy(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    // Tailwind and React set inline styles; styles cannot run code.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    // All API calls go through this site's own /api path.
    "connect-src 'self'",
    "object-src 'none'",
    // The PDF preview shows the file, built in the browser, from a blob: URL.
    "frame-src blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  loadContext: AppLoadContext,
) {
  const nonce = randomBytes(16).toString("base64");
  // Skipped in dev, where Vite's hot reload injects scripts of its own.
  if (!import.meta.env.DEV) {
    responseHeaders.set("Content-Security-Policy", contentSecurityPolicy(nonce));
    responseHeaders.set("X-Content-Type-Options", "nosniff");
    responseHeaders.set("X-Frame-Options", "DENY");
    responseHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  return renderPage(request, responseStatusCode, responseHeaders, routerContext, loadContext, { nonce });
}
