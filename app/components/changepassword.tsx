import React from "react"
import { apiFetch } from "../api"
import { notify } from "../notify"
import { MIN_PASSWORD_LENGTH, PASSWORD_RULE } from "../passwords"
import Logo from "./logo"
import { FormError, primaryButton } from "./form"
import { PasswordField } from "./passwordfield"

/**
 * Shown instead of the app when an admin chose this person's password, or theirs is weaker
 * than the rules now allow. The server refuses everything else until they pick a new one.
 */
export default function ChangePasswordScreen({ onDone, onSignOut }: { onDone: () => void; onSignOut: () => void }) {
    const [form, setForm] = React.useState({ current: "", next: "", confirm: "" })
    const [error, setError] = React.useState("")
    const [saving, setSaving] = React.useState(false)
    const set = (field: keyof typeof form) => (value: string) => setForm(current => ({ ...current, [field]: value }))

    async function save(event: React.FormEvent) {
        event.preventDefault()
        if (!form.current || !form.next || !form.confirm) return setError("Please fill in all three fields.")
        if (form.next.length < MIN_PASSWORD_LENGTH) return setError(`Your new password needs at least ${MIN_PASSWORD_LENGTH} characters.`)
        if (form.next !== form.confirm) return setError("The new passwords do not match.")
        setSaving(true)
        setError("")
        try {
            const response = await apiFetch("/resetpassword", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ current_password: form.current, new_password: form.next }),
            })
            const result = await response.json().catch(() => ({}))
            if (!response.ok || !result.success) return setError(result.error || "Could not change your password.")
            if (result.token) localStorage.setItem("token", result.token)
            notify("Password changed. You're all set.")
            onDone()
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="h-full overflow-y-auto bg-sage-50 px-4 py-10 font-sans text-sage-900">
            <div className="mx-auto max-w-md">
                <Logo />
                <form onSubmit={save} noValidate className="mt-6 rounded-2xl border border-sage-200 bg-white p-6 shadow-sm sm:p-8">
                    <h1 className="m-0 text-xl font-semibold tracking-tight">Choose your own password</h1>
                    <p className="m-0 mt-2 text-sm leading-relaxed text-sage-600">
                        Your password was set by an admin, is weaker than Healix now allows, or has turned up
                        in a data breach somewhere. Pick a new one only you know to continue.
                    </p>
                    <div className="mt-6 flex flex-col gap-4">
                        <PasswordField id="force-current" label="Current password" autoComplete="current-password"
                            value={form.current} onChange={set("current")} />
                        <PasswordField id="force-new" label="New password" autoComplete="new-password" showLength
                            value={form.next} onChange={set("next")} hint={PASSWORD_RULE} />
                        <PasswordField id="force-confirm" label="Type it again" autoComplete="new-password"
                            value={form.confirm} onChange={set("confirm")} />
                        {error && <FormError>{error}</FormError>}
                        <button type="submit" disabled={saving} className={`${primaryButton} w-full`}>
                            {saving ? "Saving…" : "Save and continue"}
                        </button>
                    </div>
                </form>
                <button type="button" onClick={onSignOut}
                    className="mx-auto mt-4 block rounded-lg px-3 py-1.5 text-sm font-medium text-sage-600 hover:bg-sage-100 hover:text-sage-900">
                    Sign out
                </button>
            </div>
        </div>
    )
}
