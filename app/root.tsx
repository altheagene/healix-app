import { API_ERROR_EVENT, MFA_SETUP_EVENT, PASSWORD_CHANGE_EVENT, apiFetch } from "./api";
import { ADMIN_ROLE_ID } from "./roles";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import Navbar from "./components/navbar";
import Modal from "./components/modal";
import Notices from "./components/notices";
import { primaryButton, secondaryButton } from "./components/form";
import React from "react";
import LoginPage from "./routes/login";
import { DemoBar, DemoPage } from "./components/demo";
import { inDemo } from "./session";
import Landing from "./components/landing";
import ChangePasswordScreen from "./components/changepassword";
import { MfaSetupScreen } from "./components/mfa";
import IdleSignOut, { IDLE_MINUTES } from "./components/idlesignout";


// The Content Security Policy and other security headers are set in entry.server.tsx.

export const links: Route.LinksFunction = () => [
  // Lets browsers install Healix as an app with its own icon and window. It still needs internet:
  // there is no service worker, so no student records are kept on the device.
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0b3d3a" />
        
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}


import './routepages.css'
import 'bootstrap-icons/font/bootstrap-icons.css';
import { useLocation, useNavigate } from "react-router";
import LoadingBar from "./components/loadingbar";
import { enableEnterToNext } from "./enternext";
export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [showNavbar, setShowNavbar] = React.useState(false);
  const [showLogoutModal, setShowLogoutModal] = React.useState(false);
  const [flashMessage, setFlashMessage] = React.useState("");
  const [apiError, setApiError] = React.useState("");

  const [validUser, setValidUser] = React.useState(false);
  // Until they choose their own password, the server refuses everything else.
  const [mustChangePassword, setMustChangePassword] = React.useState(false);
  // Their role needs two-step sign-in and it isn't set up yet; the server holds them here too.
  const [mfaSetupRequired, setMfaSetupRequired] = React.useState(false);
  // Signed-out visitors see the landing page first; Sign in shows the form.
  const [showSignIn, setShowSignIn] = React.useState(false);
  // Opened as an installed app: only staff install it, so it skips the landing page.
  const [installedApp, setInstalledApp] = React.useState(false);
  // Looking around on made-up records (components/demo.tsx), and whether that has just run out.
  const [demo, setDemo] = React.useState(false);
  const [demoEnded, setDemoEnded] = React.useState(false);
  // Whether the stored session has been read yet, so signed-in users never see the landing page flash.
  const [sessionChecked, setSessionChecked] = React.useState(false);
  const [, setRoleChecked] = React.useState(0);

  // The role saved at login can be out of date if an admin changed it since.
  // Ask the server, then re-render so pages read the current one.
  function refreshRole() {
    apiFetch("/me")
      .then(res => res.json())
      .then(me => {
        if (!me || !me.staff_id) return;
        localStorage.setItem("userid", String(me.staff_id));
        localStorage.setItem("admin", String(me.staff_category_id === ADMIN_ROLE_ID));
        localStorage.setItem("role", me.category_name || "");
        setMustChangePassword(!!me.must_change_password);
        setMfaSetupRequired(!!me.mfa_setup_required);
        setRoleChecked(n => n + 1);
      });
  }

  // Enter moves to the next field in every form, and submits from the last one.
  React.useEffect(() => enableEnterToNext(), []);

  // Server or network failures: stays up until dismissed, so it is not missed.
  React.useEffect(() => {
    const onApiError = (event: Event) => setApiError((event as CustomEvent<string>).detail);
    window.addEventListener(API_ERROR_EVENT, onApiError);
    return () => window.removeEventListener(API_ERROR_EVENT, onApiError);
  }, []);

// Only access localStorage after component mounts
React.useEffect(() => {
  // Sessions now live in an HttpOnly cookie; drop the token older versions kept here.
  localStorage.removeItem("token");
  // Only a hint: the cookie can't be read from here, so /me (refreshRole) confirms it.
  const loggedIn = localStorage.getItem("loggedIn") === "true";
  setValidUser(loggedIn);
  setDemo(loggedIn && inDemo());
  setMustChangePassword(loggedIn && localStorage.getItem("mustChangePassword") === "true");
  // iPhones and iPads report it through navigator.standalone instead.
  setInstalledApp(window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  setSessionChecked(true);
  if (loggedIn) refreshRole();

  const onExpired = () => {
    if (inDemo()) return leaveDemo(true);
    localStorage.setItem("loggedIn", "false");
    setValidUser(false);
    // They were working a moment ago: take them straight back to the form.
    setShowSignIn(true);
  };
  const onMustChange = () => setMustChangePassword(true);
  const onMfaSetup = () => setMfaSetupRequired(true);
  // Another tab started or left a demo, or signed in: the cookies are shared, so this tab
  // would otherwise show the demo while talking to the real clinic, or the reverse.
  const onOtherTab = (event: StorageEvent) => { if (event.key === "demo") window.location.reload(); };
  window.addEventListener("storage", onOtherTab);
  window.addEventListener("auth-expired", onExpired);
  window.addEventListener(PASSWORD_CHANGE_EVENT, onMustChange);
  window.addEventListener(MFA_SETUP_EVENT, onMfaSetup);
  return () => {
    window.removeEventListener("storage", onOtherTab);
    window.removeEventListener("auth-expired", onExpired);
    window.removeEventListener(PASSWORD_CHANGE_EVENT, onMustChange);
    window.removeEventListener(MFA_SETUP_EVENT, onMfaSetup);
  };
}, []);

function validate() {
  localStorage.setItem("loggedIn", "true");
  setValidUser(true);
  setDemo(inDemo());
  setMustChangePassword(localStorage.getItem("mustChangePassword") === "true");
  // Picks up whether two-step sign-in still needs setting up.
  refreshRole();

  setFlashMessage("Logged in successfully!");
  setTimeout(() => setFlashMessage(""), 3000);
}

/** Leaving erases the demo's records on the server. `ended` when it ran out by itself. */
function leaveDemo(ended = false) {
  if (!ended) apiFetch("/signout", { method: "POST" }).catch(() => {});
  localStorage.removeItem("demo");
  localStorage.setItem("loggedIn", "false");
  setValidUser(false);
  setDemo(false);
  setShowSignIn(false);
  setShowLogoutModal(false);
  setMustChangePassword(false);
  setMfaSetupRequired(false);
  setDemoEnded(ended);
  navigate(ended ? "/demo" : "/", { replace: true });
}

function logout() {
  if (demo) return leaveDemo();
  // End the session on the server too, so a copied token stops working.
  apiFetch("/logout", { method: "POST" }).catch(() => {});
  setShowLogoutModal(false);
  navigate('/', {replace :true})
  setValidUser(false);
  setFlashMessage("Logged out!");
  setTimeout(() => setFlashMessage(""), 3000);
  localStorage.removeItem("mustChangePassword");
  localStorage.setItem("loggedIn", "false");
  setMustChangePassword(false);
  setMfaSetupRequired(false);
}

// Signs out this browser only. Unlike Log out, sessions on other devices carry on.
const idleSignOut = React.useCallback(() => {
  // Page scripts can't clear the HttpOnly cookie, so the server does.
  apiFetch("/signout", { method: "POST" }).catch(() => {});
  if (inDemo()) return leaveDemo(true);
  localStorage.setItem("loggedIn", "false");
  setValidUser(false);
  setShowSignIn(true);
  setFlashMessage(`Signed out after ${IDLE_MINUTES} minutes without activity.`);
  setTimeout(() => setFlashMessage(""), 5000);
}, []);

function passwordChosen() {
  localStorage.removeItem("mustChangePassword");
  setMustChangePassword(false);
}

  return (
    <>
      {apiError && (
        <div role="alert" className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-4 bg-red-700 px-4 py-2.5 text-sm text-white shadow">
          <span><i className="bi bi-exclamation-triangle-fill mr-2" aria-hidden="true" />{apiError} What you see may be incomplete.</span>
          <button type="button" onClick={() => setApiError("")} className="rounded-md border border-white/40 px-2.5 py-1 text-xs font-medium hover:bg-white/10">
            Dismiss
          </button>
        </div>
      )}
      <Notices />
      {validUser && <LoadingBar />}
      {flashMessage && (
        <div className="flash-message" role="status" aria-live="polite" style={{backgroundColor: validUser ? 'var(--color-leaf-600)' : 'var(--color-red-600)'}}>{flashMessage}</div>
      )}

      {validUser && <IdleSignOut onSignOut={idleSignOut} />}
      {validUser && mustChangePassword ? (
        <ChangePasswordScreen onDone={passwordChosen} onSignOut={logout} />
      ) : validUser && mfaSetupRequired ? (
        <MfaSetupScreen onDone={() => setMfaSetupRequired(false)} onSignOut={logout} />
      ) : validUser ?
        <div className="flex h-screen flex-col">
          {demo && <DemoBar onLeave={() => leaveDemo()} />}
          <div id="main-content" style={{ flex: 1, minHeight: 0, height: "auto" }}>
            <Navbar
              expanded={showNavbar}
              onToggle={() => setShowNavbar(open => !open)}
              onLogout={() => setShowLogoutModal(true)}
            />
            <div className="min-w-0 flex-1 overflow-y-auto bg-white px-8 py-7">
              {/* Keyed by path so each page fades in when you open it. */}
              <div key={location.pathname} className="page-enter">
                <Outlet />
              </div>
            </div>
            {showLogoutModal && (
              <Modal title="Log out?" onClose={() => setShowLogoutModal(false)} width={400}>
                <p className="m-0 px-6 py-5 text-sm text-sage-600">You will need to sign in again to continue.</p>
                <div className="flex justify-end gap-2 border-t border-sage-100 px-6 py-4">
                  <button type="button" onClick={() => setShowLogoutModal(false)} className={secondaryButton}>Cancel</button>
                  <button type="button" onClick={logout} className={primaryButton}>Log out</button>
                </div>
              </Modal>
            )}
          </div>
        </div>
        : !sessionChecked ? null
        : location.pathname === "/demo" ? (
          <DemoPage ended={demoEnded}
            onStarted={() => { validate(); navigate("/", { replace: true }); }}
            onSignIn={() => { setShowSignIn(true); navigate("/"); }}
            onBack={() => { setShowSignIn(false); navigate("/"); }} />
        )
        : showSignIn || installedApp ? (
          <LoginPage validate={validate} onBack={installedApp ? undefined : () => setShowSignIn(false)}
            setFlash={() => {setFlashMessage('Invalid credentials!'); setTimeout(() => setFlashMessage(""), 3000);}}/>
        ) : (
          <Landing onSignIn={() => setShowSignIn(true)} />
        )
      }    
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
