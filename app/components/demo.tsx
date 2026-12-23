import React from "react"
import { apiFetch } from "../api"
import { rememberSignIn } from "../session"
import { FormError } from "./form"
import Logo from "./logo"

/*
 * The demo: the whole app on made-up records, with no account (backend/demo_app.py).
 * Each visitor gets a clinic of their own, which is erased when they leave.
 */

// From least to most access. Nurses and doctors can do the same things in Healix (CLINICIANS
// in backend/roles.py), so they share a card; the demo signs in as the nurse.
const DEMO_ROLES = [
    { role: "staff", title: "Front desk", icon: "bi-person-badge", lead: "Can", can: ["Check students in", "Book appointments", "Log calls to parents"] },
    { role: "nurse", title: "Nurse or doctor", icon: "bi-heart-pulse", lead: "Front desk, plus", can: ["Record and close visits", "Give medicine and manage stock", "Open clinic reports"] },
    { role: "admin", title: "Admin", icon: "bi-shield-lock", lead: "Nurse or doctor, plus", can: ["Manage staff accounts", "Reset passwords", "Read the audit log"] },
]

const TO_TRY = [
    "As the nurse, call in Mika Santos, who is waiting, and give amoxicillin. She is allergic to penicillin.",
    "Give Rafael Manalo more paracetamol. He had some less than an hour ago.",
    "Switch to the front desk at the top of the page and see what disappears.",
]

/** Starts a demo, or changes who you are in it. Returns what went wrong, or "" if nothing did. */
async function signInAs(role: string, path: "/demo/start" | "/demo/role") {
    const response = await apiFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.user) return result.error || "The demo couldn't start. Please try again."
    rememberSignIn(result.user, true)
    return ""
}

export function DemoPage({ ended, onStarted, onSignIn, onBack }: {
    ended: boolean; onStarted: () => void; onSignIn: () => void; onBack: () => void
}) {
    const [starting, setStarting] = React.useState("")
    const [error, setError] = React.useState("")

    async function start(role: string) {
        setStarting(role)
        setError("")
        const problem = await signInAs(role, "/demo/start")
        if (!problem) return onStarted()
        setError(problem)
        setStarting("")
    }

    return (
        <div className="h-full overflow-y-auto bg-white font-sans text-sage-900">
            <div className="mx-auto flex min-h-full max-w-5xl flex-col px-6 py-6 sm:px-10">
                <header className="flex items-center justify-between">
                    <Logo />
                    <button type="button" onClick={onBack}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-sage-600 transition hover:bg-sage-100 hover:text-sage-900">
                        <i className="bi bi-arrow-left" aria-hidden="true" /> Back to Healix
                    </button>
                </header>

                <main className="flex-1 py-10">
                    {ended && (
                        <p role="status" className="m-0 mb-6 rounded-2xl bg-sage-100 px-4 py-3 text-sm text-sage-700">
                            Your demo has ended and its records are erased. Start another one any time.
                        </p>
                    )}
                    <h1 className="m-0 text-[2.4rem] font-medium leading-tight tracking-tight">Try Healix as anyone in the clinic</h1>
                    <p className="m-0 mt-3 max-w-xl text-[15px] leading-relaxed text-sage-600">
                        Pick a role to open a working clinic with made-up students. No account needed. Not sure? Start as
                        the nurse. Anything you change is yours alone, and is erased when you leave.
                    </p>
                    {error && <div className="mt-6"><FormError>{error}</FormError></div>}

                    <ul className="m-0 mt-8 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-3">
                        {DEMO_ROLES.map(({ role, title, icon, lead, can }) => (
                            <li key={role}>
                                <button type="button" onClick={() => start(role)} disabled={Boolean(starting)}
                                    className="group flex h-full w-full flex-col items-start rounded-3xl border-none bg-sage-100 p-6 text-left transition hover:bg-citron-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-wait disabled:opacity-70">
                                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg text-brand-800" aria-hidden="true">
                                        <i className={`bi ${icon}`} />
                                    </span>
                                    <span className="mt-4 text-lg font-semibold text-sage-900">{title}</span>
                                    <span className="mt-3 text-sm text-sage-600">{lead}</span>
                                    {can.map(thing => (
                                        <span key={thing} className="mt-1.5 flex gap-2 text-[15px] leading-snug text-sage-900">
                                            <i className="bi bi-check-lg text-leaf-700" aria-hidden="true" />{thing}
                                        </span>
                                    ))}
                                    <span className="mt-auto pt-6 text-[15px] font-semibold text-brand-800">
                                        {starting === role ? "Opening the clinic..." : <>Start <i className="bi bi-arrow-right" aria-hidden="true" /></>}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                    <section aria-labelledby="demo-try" className="mt-10">
                        <h2 id="demo-try" className="m-0 text-base font-semibold">Things to try</h2>
                        <ul className="m-0 mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-sage-700">
                            {TO_TRY.map(text => <li key={text}>{text}</li>)}
                        </ul>
                    </section>
                </main>

                <footer className="text-xs text-sage-500">
                    Please don't type real students' details here. Work in the clinic?{" "}
                    <button type="button" onClick={onSignIn} className="border-none bg-transparent p-0 font-semibold text-brand-800 underline">Sign in</button>
                </footer>
            </div>
        </div>
    )
}

/** Above every page while in the demo: what this is, a way to change role, and the way out. */
export function DemoBar({ onLeave }: { onLeave: () => void }) {
    const [role, setRole] = React.useState("")
    const [error, setError] = React.useState("")
    React.useEffect(() => {
        const current = (localStorage.getItem("role") || "").toLowerCase()
        setRole(DEMO_ROLES.some(item => item.role === current) ? current : "nurse")
    }, [])

    async function change(next: string) {
        const before = role
        setRole(next)
        setError("")
        const problem = await signInAs(next, "/demo/role")
        // A fresh start, so no page keeps what the last role could see.
        if (!problem) return window.location.assign("/")
        setRole(before)
        setError(problem)
    }

    return (
        <aside aria-label="Demo" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-brand-800 px-4 py-2 text-sm text-white">
            <p className="m-0 min-w-0 flex-1 basis-64">
                <strong className="font-semibold text-citron-300">Demo.</strong>{" "}
                {error || "Every student here is made up. Please don't type real details."}
            </p>
            <label className="flex items-center gap-2">
                Viewing as
                <select value={role} onChange={e => change(e.target.value)}
                    className="rounded-lg border-none bg-white px-2 py-1 text-sm font-medium text-sage-900">
                    {DEMO_ROLES.map(item => <option key={item.role} value={item.role}>{item.title}</option>)}
                </select>
            </label>
            <button type="button" onClick={onLeave}
                className="rounded-lg border border-white/40 bg-transparent px-3 py-1 text-sm font-medium text-white hover:bg-white/10">
                Leave demo
            </button>
        </aside>
    )
}
