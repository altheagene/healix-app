import { apiFetch } from "../api";
import ClinicScene from "~/components/clinicscene";
import Logo from "~/components/logo";
import { rememberSignIn } from "../session";
import React from 'react'
import { Link } from "react-router";
import { Field, FormError, inputClass } from "~/components/form";
import { MfaCodeStep } from "~/components/mfa";

/** The sign-in page, in the landing page's style: the clinic picture beside the form. */
export default function LoginPage(props: { validate: () => void; onBack?: () => void; setFlash?: () => void }) {
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState('');
  const [signingIn, setSigningIn] = React.useState(false);
  // Set once the password is right for an account with two-step sign-in: the code comes next.
  const [mfaToken, setMfaToken] = React.useState('');

  // The server has set the session cookie; this keeps only what the pages show.
  function finishSignIn(result: { user: Record<string, any> }) {
    rememberSignIn(result.user);
    props.validate();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) return setError('Enter your username and password.');
    setSigningIn(true);
    setError('');
    try {
      const response = await apiFetch(`/validateuser`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const result = await response.json();
      if (response.ok && result.mfa_required) {
        setMfaToken(result.mfa_token);
        setPassword('');
        return;
      }
      if (response.ok && result.user) return finishSignIn(result);
      // The server explains throttling and switched-off accounts; otherwise keep it vague.
      setError(result.error || 'Invalid username or password.');
    } catch {
      setError('Could not reach Healix. Check your connection and try again.');
    } finally {
      setSigningIn(false);
    }
  }

  return (
    // The app pins <body> to the screen, so this page scrolls itself on short screens.
    <div className="h-full overflow-y-auto bg-white font-sans text-sage-900">
      <div className="grid min-h-full grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
        <BrandPanel />

        <main className="flex flex-col px-6 py-6 sm:px-10">
          <div className="flex items-center justify-between">
            <span className="lg:invisible"><Logo /></span>
            {props.onBack && (
              <button type="button" onClick={props.onBack}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-sage-600 transition hover:bg-sage-100 hover:text-sage-900">
                <i className="bi bi-arrow-left" aria-hidden="true" /> Back to Healix
              </button>
            )}
          </div>

          <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
            <h1 className="m-0 text-[2.2rem] font-medium leading-tight tracking-tight">{mfaToken ? "One more step" : "Welcome back"}</h1>
            <p className="m-0 mt-2 text-sm text-sage-600">
              {mfaToken ? "Your account uses two-step sign-in." : "Sign in with the account your clinic admin gave you."}
            </p>

            {mfaToken ? (
              <MfaCodeStep mfaToken={mfaToken} onSignedIn={finishSignIn} onBack={() => setMfaToken('')} />
            ) : (<>

            {/* A real form, so Enter submits and password managers recognise it. */}
            <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4">
              {error && <FormError>{error}</FormError>}
              <Field label="Username" htmlFor="login-username">
                <input id="login-username" className={inputClass} autoComplete="username" autoFocus value={username}
                  aria-invalid={Boolean(error) && !username.trim()}
                  onChange={(e) => { setUsername(e.target.value); setError('') }} />
              </Field>
              <Field label="Password" htmlFor="login-password">
                <div className="relative">
                  <input id="login-password" type={showPassword ? "text" : "password"} className={`${inputClass} pr-11`}
                    autoComplete="current-password" value={password}
                    onChange={(e) => { setPassword(e.target.value); setError('') }} />
                  <button type="button" onClick={() => setShowPassword(shown => !shown)} aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-sage-400 hover:text-sage-700">
                    <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                  </button>
                </div>
              </Field>
              <button type="submit" disabled={signingIn}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 py-3 text-[15px] font-semibold text-white transition hover:bg-brand-900 disabled:cursor-wait disabled:opacity-70">
                {signingIn ? "Signing in..." : <>Sign in <i className="bi bi-arrow-right" aria-hidden="true" /></>}
              </button>
            </form>

            <p className="m-0 mt-6 rounded-2xl bg-sage-50 px-4 py-3 text-xs leading-relaxed text-sage-600">
              <i className="bi bi-key mr-1.5 text-sage-500" aria-hidden="true" />
              Forgot your password? Ask your clinic admin to reset it from the Staff page.
            </p>
            {/* Not in the installed app, which only clinic staff have. */}
            {props.onBack && (
              <p className="m-0 mt-4 text-center text-sm text-sage-600">
                Just looking? <Link to="/demo" className="font-semibold text-brand-800">Try the demo</Link>
              </p>
            )}
            </>)}
          </div>

          <p className="m-0 text-center text-xs text-sage-400">Healix is for clinic staff. Students and parents don't sign in.</p>
        </main>
      </div>
    </div>
  );
}


/** The picture side; decoration only, hidden on phones. */
function BrandPanel() {
  return (
    <aside aria-hidden="true" className="relative m-3 hidden overflow-hidden rounded-3xl bg-leaf-100 lg:block">
      <ClinicScene bed className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-x-0 top-0 bg-leaf-100 p-8 pb-6">
        <Logo />
        <p className="m-0 mt-6 max-w-sm text-[2rem] font-semibold leading-[1.12] tracking-tight text-sage-900">
          Every visit, medicine and parent call, on record.
        </p>
      </div>
    </aside>
  )
}
