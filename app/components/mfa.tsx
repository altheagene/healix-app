import React from "react"
import { apiFetch } from "../api"
import { notify } from "../notify"
import Logo from "./logo"
import Modal from "./modal"
import { Field, FormError, ModalForm, inputClass, primaryButton, secondaryButton } from "./form"
import { PasswordField } from "./passwordfield"

/*
 * Two-step sign-in (backend/controllers/mfa_controller.py): after the password, a
 * 6-digit code from an authenticator app on the person's phone. Recovery codes stand in
 * when the phone is lost; each works once.
 */

export const AUTHENTICATOR_APPS = "Google Authenticator, Microsoft Authenticator or Bitwarden Authenticator"

/** The 6-digit code box, sized and typed so phones show the number pad and can autofill. */
export function CodeInput({ id, value, onChange, recovery = false }: {
    id: string; value: string; onChange: (value: string) => void; recovery?: boolean
}) {
    return recovery ? (
        <input id={id} className={`${inputClass} font-mono tracking-wider`} autoComplete="off" spellCheck={false}
            placeholder="xxxxx-xxxxx" value={value} onChange={e => onChange(e.target.value)} />
    ) : (
        <input id={id} className={`${inputClass} text-center font-mono text-lg tracking-[0.4em]`} inputMode="numeric"
            autoComplete="one-time-code" maxLength={7} placeholder="000000" value={value}
            onChange={e => onChange(e.target.value.replace(/[^\d ]/g, ""))} />
    )
}

/** Sign-in, step two. `onSignedIn` gets the same answer a password-only sign-in gives. */
export function MfaCodeStep({ mfaToken, onSignedIn, onBack }: {
    mfaToken: string
    onSignedIn: (result: { user: Record<string, unknown>; recovery_codes_left: number }) => void
    onBack: () => void
}) {
    const [code, setCode] = React.useState("")
    const [recovery, setRecovery] = React.useState(false)
    const [remember, setRemember] = React.useState(false)
    const [error, setError] = React.useState("")
    const [checking, setChecking] = React.useState(false)

    async function submit(event: React.FormEvent) {
        event.preventDefault()
        if (!code.trim()) return setError(recovery ? "Type one of your recovery codes." : "Type the 6-digit code from your app.")
        setChecking(true)
        setError("")
        try {
            const response = await apiFetch("/verifymfa", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mfa_token: mfaToken, code, remember: remember && !recovery }),
            })
            const result = await response.json().catch(() => ({}))
            if (response.ok && result.user) {
                if (recovery) notify(`Recovery code used. ${result.recovery_codes_left} left; make new ones in My Profile.`)
                return onSignedIn(result)
            }
            setError(result.error || "That code did not work.")
            setCode("")
        } catch {
            setError("Could not reach Healix. Check your connection and try again.")
        } finally {
            setChecking(false)
        }
    }

    return (
        <form onSubmit={submit} noValidate className="mt-8 space-y-4">
            {error && <FormError>{error}</FormError>}
            <Field label={recovery ? "Recovery code" : "6-digit code"} htmlFor="mfa-code"
                hint={recovery ? "One of the codes you saved when you set up two-step sign-in. Each works once."
                    : `Open your authenticator app (${AUTHENTICATOR_APPS}) and type the code shown for Healix.`}>
                <CodeInput id="mfa-code" value={code} onChange={value => { setCode(value); setError("") }} recovery={recovery} />
            </Field>
            {!recovery && (
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-sage-900">
                    <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-800" />
                    <span>
                        Remember this device for 30 days
                        <span className="block text-sage-600">You will still need your password. Leave this off on a shared computer.</span>
                    </span>
                </label>
            )}
            <button type="submit" disabled={checking}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-citron-300 px-5 py-3 text-sm font-semibold text-brand-900 transition hover:bg-citron-400 disabled:cursor-wait disabled:opacity-70">
                {checking ? "Checking..." : <>Continue <i className="bi bi-arrow-right" aria-hidden="true" /></>}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <button type="button" onClick={onBack} className="rounded-lg px-2 py-1 font-medium text-sage-600 hover:bg-sage-100">
                    <i className="bi bi-arrow-left" aria-hidden="true" /> Back
                </button>
                <button type="button" onClick={() => { setRecovery(r => !r); setCode(""); setError("") }}
                    className="rounded-lg px-2 py-1 font-medium text-brand-800 hover:bg-brand-50">
                    {recovery ? "Use the 6-digit code" : "Lost your phone? Use a recovery code"}
                </button>
            </div>
        </form>
    )
}

/**
 * Turning it on: scan the QR code, confirm one code, then save the recovery codes.
 * `onDone` runs after the recovery codes have been saved.
 */
export function MfaSetup({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
    const [setup, setSetup] = React.useState<{ secret: string; uri: string } | null>(null)
    const [qr, setQr] = React.useState("")
    const [code, setCode] = React.useState("")
    const [error, setError] = React.useState("")
    const [saving, setSaving] = React.useState(false)
    const [codes, setCodes] = React.useState<string[] | null>(null)

    React.useEffect(() => {
        let cancelled = false
        apiFetch("/mfa/setup", { method: "POST" }).then(res => res.json()).then(async data => {
            if (cancelled || !data?.uri) return
            setSetup(data)
            const { toDataURL } = await import("qrcode")
            const image = await toDataURL(data.uri, { margin: 1, width: 200, color: { dark: "#0b3d3a", light: "#ffffff" } })
            if (!cancelled) setQr(image)
        }).catch(() => setError("Could not start the setup. Please try again."))
        return () => { cancelled = true }
    }, [])

    async function confirm(event: React.FormEvent) {
        event.preventDefault()
        if (code.replace(/\D/g, "").length !== 6) return setError("Type the 6-digit code your app shows for Healix.")
        setSaving(true)
        setError("")
        try {
            const response = await apiFetch("/mfa/enable", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code }),
            })
            const result = await response.json().catch(() => ({}))
            if (!response.ok || !result.success) return setError(result.error || "Could not turn it on.")
            // Other sessions, signed in with the password only, have just ended; this one
            // carries on with the fresh cookie the server sent.
            setCodes(result.recovery_codes)
        } finally {
            setSaving(false)
        }
    }

    if (codes) return <RecoveryCodes codes={codes} onDone={() => { notify("Two-step sign-in is on."); onDone() }} />

    const grouped = setup?.secret.match(/.{1,4}/g)?.join(" ") ?? ""
    return (
        <form onSubmit={confirm} noValidate className="flex flex-col gap-5">
            <ol className="m-0 flex list-none flex-col gap-5 p-0 text-sm text-sage-700">
                <li>
                    <p className="m-0 font-semibold text-sage-900">1. Install an authenticator app on your phone</p>
                    <p className="m-0 mt-1 text-sage-600">{AUTHENTICATOR_APPS} are all free.</p>
                </li>
                <li>
                    <p className="m-0 font-semibold text-sage-900">2. In the app, add an account and scan this code</p>
                    <div className="mt-3 flex flex-col items-center gap-3 rounded-xl border border-sage-200 bg-sage-50/60 p-4 sm:flex-row sm:items-start">
                        <div className="flex h-[200px] w-[200px] flex-shrink-0 items-center justify-center rounded-lg bg-white">
                            {qr ? <img src={qr} alt="QR code to add Healix to your authenticator app" width={200} height={200} />
                                : <i className="bi bi-arrow-repeat animate-spin text-sage-400" aria-label="Making the code" />}
                        </div>
                        <div className="min-w-0 text-xs text-sage-600">
                            <p className="m-0">Can't scan? Choose "enter a setup key" in the app and type:</p>
                            <p className="m-0 mt-2 select-all break-all rounded-lg bg-white px-3 py-2 font-mono text-sm tracking-wider text-sage-900">{grouped || "…"}</p>
                            <p className="m-0 mt-2">Account: Healix. Type: time-based.</p>
                        </div>
                    </div>
                </li>
                <li>
                    <p className="m-0 font-semibold text-sage-900">3. Type the 6-digit code the app now shows</p>
                    <div className="mt-2 max-w-[220px]">
                        <label htmlFor="mfa-setup-code" className="sr-only">6-digit code</label>
                        <CodeInput id="mfa-setup-code" value={code} onChange={value => { setCode(value); setError("") }} />
                    </div>
                </li>
            </ol>
            {error && <FormError>{error}</FormError>}
            <div className="flex justify-end gap-2">
                {onCancel && <button type="button" onClick={onCancel} className={secondaryButton}>Cancel</button>}
                <button type="submit" disabled={saving || !setup} className={primaryButton}>{saving ? "Checking…" : "Turn on"}</button>
            </div>
        </form>
    )
}

/** Shown once, right after they are made. Only their hashes are kept on the server. */
export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
    const [saved, setSaved] = React.useState(false)
    const text = `Healix recovery codes (each works once)\n\n${codes.join("\n")}\n`

    function download() {
        const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }))
        const link = document.createElement("a")
        link.href = url
        link.download = "healix-recovery-codes.txt"
        link.click()
        URL.revokeObjectURL(url)
    }

    return (
        <div className="flex flex-col gap-4 text-sm">
            <p className="m-0 text-sage-700">
                If you lose your phone, sign in with one of these instead of a 6-digit code. Each works once.
                Keep them somewhere safe, like your password manager. <strong>They won't be shown again.</strong>
            </p>
            <ul className="m-0 grid list-none grid-cols-2 gap-2 rounded-xl border border-sage-200 bg-sage-50/60 p-4 font-mono text-sm text-sage-900">
                {codes.map(code => <li key={code} className="select-all">{code}</li>)}
            </ul>
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { navigator.clipboard?.writeText(text).then(() => notify("Copied.")) }} className={secondaryButton}>
                    <i className="bi bi-clipboard" aria-hidden="true" /> Copy
                </button>
                <button type="button" onClick={download} className={secondaryButton}>
                    <i className="bi bi-download" aria-hidden="true" /> Download
                </button>
            </div>
            <label className="flex items-center gap-2 text-sage-700">
                <input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} className="h-4 w-4 accent-brand-800" />
                I've saved these codes
            </label>
            <div className="flex justify-end">
                <button type="button" disabled={!saved} onClick={onDone} className={primaryButton}>Done</button>
            </div>
        </div>
    )
}

/** Instead of the app, for roles that need two-step sign-in until they have set it up. */
export function MfaSetupScreen({ onDone, onSignOut }: { onDone: () => void; onSignOut: () => void }) {
    return (
        <div className="h-full overflow-y-auto bg-sage-50 px-4 py-10 font-sans text-sage-900">
            <div className="mx-auto max-w-xl">
                <Logo />
                <div className="mt-6 rounded-2xl border border-sage-200 bg-white p-6 shadow-sm sm:p-8">
                    <h1 className="m-0 text-xl font-semibold tracking-tight">Set up two-step sign-in</h1>
                    <p className="m-0 mb-6 mt-2 text-sm leading-relaxed text-sage-600">
                        Your role can see and change student health records, so Healix asks for a code from your phone
                        as well as your password. It takes about two minutes, once.
                    </p>
                    <MfaSetup onDone={onDone} />
                </div>
                <button type="button" onClick={onSignOut}
                    className="mx-auto mt-4 block rounded-lg px-3 py-1.5 text-sm font-medium text-sage-600 hover:bg-sage-100 hover:text-sage-900">
                    Sign out
                </button>
            </div>
        </div>
    )
}

/** The two-step sign-in row of My Profile's Security card. */
export function TwoStepSettings() {
    const [status, setStatus] = React.useState<{ enabled: boolean; required: boolean; recovery_codes_left: number } | null>(null)
    const [dialog, setDialog] = React.useState<"setup" | "codes" | "off" | null>(null)
    const [password, setPassword] = React.useState("")
    const [error, setError] = React.useState("")
    const [saving, setSaving] = React.useState(false)
    const [newCodes, setNewCodes] = React.useState<string[] | null>(null)

    const load = React.useCallback(() => {
        apiFetch("/mfa/status").then(res => res.json()).then(data => { if (data && "enabled" in data) setStatus(data) })
    }, [])
    React.useEffect(load, [load])

    function open(which: "setup" | "codes" | "off") {
        setPassword("")
        setError("")
        setNewCodes(null)
        setDialog(which)
    }
    function close() {
        setDialog(null)
        load()
    }

    async function confirmWithPassword() {
        if (!password) return setError("Type your password.")
        setSaving(true)
        setError("")
        try {
            const response = await apiFetch(dialog === "off" ? "/mfa/disable" : "/mfa/recoverycodes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password }),
            })
            const result = await response.json().catch(() => ({}))
            if (!response.ok || !result.success) return setError(result.error || "That did not work.")
            if (dialog === "off") { notify("Two-step sign-in is off."); close() }
            else setNewCodes(result.recovery_codes)
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="flex flex-col gap-3 border-t border-sage-100 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <p className="m-0 flex items-center gap-2 text-sm font-medium">
                    Two-step sign-in
                    {status && (
                        <span className={`rounded-full px-2 py-0.5 text-[0.68rem] font-semibold ${status.enabled ? "bg-leaf-100 text-leaf-800" : "bg-sage-100 text-sage-600"}`}>
                            {status.enabled ? "On" : "Off"}
                        </span>
                    )}
                </p>
                <p className="m-0 mt-0.5 text-xs text-sage-500">
                    {!status ? "…"
                        : status.enabled ? `A code from your phone after your password. ${status.recovery_codes_left} recovery codes left.`
                        : "Ask for a code from your phone as well as your password."}
                </p>
            </div>
            <div className="flex flex-wrap gap-2 self-start sm:self-center">
                {status && !status.enabled && (
                    <button type="button" onClick={() => open("setup")} className={secondaryButton}>
                        <i className="bi bi-phone" aria-hidden="true" /> Turn on
                    </button>
                )}
                {status?.enabled && (
                    <button type="button" onClick={() => open("codes")} className={secondaryButton}>New recovery codes</button>
                )}
                {status?.enabled && !status.required && (
                    <button type="button" onClick={() => open("off")} className={secondaryButton}>Turn off</button>
                )}
            </div>

            {dialog === "setup" && (
                <Modal title="Turn on two-step sign-in" onClose={close} width={620}>
                    <div className="px-6 py-5"><MfaSetup onDone={close} onCancel={close} /></div>
                </Modal>
            )}
            {(dialog === "codes" || dialog === "off") && (
                newCodes ? (
                    <Modal title="Your new recovery codes" onClose={close} width={520}>
                        <div className="px-6 py-5"><RecoveryCodes codes={newCodes} onDone={close} /></div>
                    </Modal>
                ) : (
                    <ModalForm title={dialog === "off" ? "Turn off two-step sign-in?" : "Make new recovery codes?"} onClose={close}
                        onSubmit={confirmWithPassword} saving={saving} error={error} width={440} danger={dialog === "off"}
                        submitLabel={dialog === "off" ? "Turn off" : "Make new codes"}>
                        <p className="m-0 text-sm text-sage-600">
                            {dialog === "off" ? "Your password alone will open your account again."
                                : "Your old recovery codes stop working."} Type your password to confirm.
                        </p>
                        <PasswordField id="mfa-confirm-password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
                    </ModalForm>
                )
            )}
        </div>
    )
}
