import React from "react"
import { Field, inputClass } from "./form"
import { MIN_PASSWORD_LENGTH } from "../passwords"

/** A password input with a show/hide button and, for new passwords, how far it is from long enough. */
export function PasswordField({ id, label, value, onChange, hint, autoComplete, showLength = false, required = true }: {
    id: string
    label: string
    value: string
    onChange: (value: string) => void
    hint?: string
    autoComplete: "current-password" | "new-password"
    showLength?: boolean
    required?: boolean
}) {
    const [visible, setVisible] = React.useState(false)
    const hintId = hint ? `${id}-hint` : undefined
    return (
        <Field label={label} htmlFor={id} required={required}>
            <div className="relative">
                <input id={id} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value}
                    onChange={e => onChange(e.target.value)} aria-describedby={hintId} className={`${inputClass} pr-10`} />
                <button type="button" onClick={() => setVisible(open => !open)} aria-pressed={visible}
                    aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-sage-400 hover:text-sage-700">
                    <i className={`bi ${visible ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                </button>
            </div>
            {showLength && <PasswordLength value={value} />}
            {hint && <p id={hintId} className="m-0 mt-1.5 text-xs text-sage-500">{hint}</p>}
        </Field>
    )
}

/** A bar that fills as the password gets long enough. */
export function PasswordLength({ value }: { value: string }) {
    const enough = value.length >= MIN_PASSWORD_LENGTH
    const share = Math.min(value.length / MIN_PASSWORD_LENGTH, 1)
    return (
        <div className="mt-2 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sage-100" aria-hidden="true">
                <div className={`h-full rounded-full transition-all ${enough ? "bg-leaf-500" : "bg-citron-400"}`} style={{ width: `${share * 100}%` }} />
            </div>
            <span className={`flex-shrink-0 text-xs tabular-nums ${enough ? "text-leaf-700" : "text-sage-500"}`}>
                {enough
                    ? <><i className="bi bi-check-circle-fill mr-1" aria-hidden="true" />Long enough</>
                    : !value ? `${MIN_PASSWORD_LENGTH}+ characters`
                    : `${MIN_PASSWORD_LENGTH - value.length} more`}
            </span>
        </div>
    )
}
