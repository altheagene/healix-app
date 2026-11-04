import React from "react"
import { keepAlive } from "../api"
import Modal from "./modal"
import { primaryButton, secondaryButton } from "./form"

/*
 * Clinic computers are shared, so a session left open must not stay open. After IDLE_MS
 * with no typing, clicking or scrolling, this signs out, with a warning a minute before.
 * The server ends idle sessions on its own too (backend/auth.py); while someone is busy
 * without saving, such as typing a long note, this pings it so their session stays alive.
 * The last activity is shared through localStorage, so a busy tab keeps other tabs open.
 */
const IDLE_MS = 20 * 60_000
const WARN_MS = 60_000
const KEEPALIVE_MS = 5 * 60_000
const ACTIVITY_KEY = "lastActivity"
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"] as const

export const IDLE_MINUTES = IDLE_MS / 60_000

function lastActivity() {
    try { return Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now() } catch { return Date.now() }
}

export default function IdleSignOut({ onSignOut }: { onSignOut: () => void }) {
    const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null)
    const signOut = React.useRef(onSignOut)
    signOut.current = onSignOut
    const markActive = React.useRef(() => {})

    React.useEffect(() => {
        let lastWrite = 0
        let lastPing = Date.now()
        const mark = () => {
            const now = Date.now()
            if (now - lastWrite < 1000) return
            lastWrite = now
            try { localStorage.setItem(ACTIVITY_KEY, String(now)) } catch { /* this tab still counts its own */ }
        }
        markActive.current = () => { lastWrite = 0; mark() }
        markActive.current()
        ACTIVITY_EVENTS.forEach(name => window.addEventListener(name, mark, { passive: true }))
        const timer = window.setInterval(() => {
            const idle = Date.now() - lastActivity()
            if (idle >= IDLE_MS) { signOut.current(); return }
            setSecondsLeft(idle >= IDLE_MS - WARN_MS ? Math.ceil((IDLE_MS - idle) / 1000) : null)
            if (idle < KEEPALIVE_MS && Date.now() - lastPing > KEEPALIVE_MS) {
                lastPing = Date.now()
                keepAlive()
            }
        }, 1000)
        return () => {
            window.clearInterval(timer)
            ACTIVITY_EVENTS.forEach(name => window.removeEventListener(name, mark))
        }
    }, [])

    if (secondsLeft === null) return null
    return (
        <Modal title="Still there?" onClose={() => markActive.current()} width={420}>
            <p className="m-0 px-6 py-5 text-sm leading-relaxed text-sage-600">
                To keep student records private on shared computers, Healix signs you out after {IDLE_MINUTES} minutes
                without activity. Signing out in <strong className="tabular-nums text-sage-900">{secondsLeft} s</strong>.
            </p>
            <div className="flex justify-end gap-2 border-t border-sage-100 px-6 py-4">
                <button type="button" onClick={() => signOut.current()} className={secondaryButton}>Sign out now</button>
                <button type="button" onClick={() => { markActive.current(); keepAlive() }} className={primaryButton}>Stay signed in</button>
            </div>
        </Modal>
    )
}
