import React from "react"
import { Link, useNavigate } from "react-router"
import { apiFetch } from "../api"
import CheckIn from "./checkin"

/*
 * The dashboard's quick actions: check a student into the queue without leaving the
 * page, and one click to the things done most often, with live counts where they help.
 */

type Tile = { to: string; icon: string; title: string; detail: string; tone?: "amber" | "red" }

export default function QuickActions() {
    const navigate = useNavigate()
    const [waiting, setWaiting] = React.useState<number | null>(null)
    const [beingSeen, setBeingSeen] = React.useState<number | null>(null)
    const [reorder, setReorder] = React.useState<number | null>(null)
    const [expiring, setExpiring] = React.useState<number | null>(null)

    const loadCounts = React.useCallback(() => {
        Promise.all([
            apiFetch("/clinicqueue").then(res => res.json()).catch(() => []),
            apiFetch("/clinicnow").then(res => res.json()).catch(() => []),
        ]).then(([queue, open]) => {
            const line = Array.isArray(queue) ? queue : []
            setWaiting(line.filter((row: { status: string }) => row.status === "waiting").length)
            setBeingSeen(line.filter((row: { status: string }) => row.status === "seeing").length + (Array.isArray(open) ? open.length : 0))
        })
    }, [])

    React.useEffect(() => {
        loadCounts()
        const timer = setInterval(loadCounts, 60_000)
        apiFetch("/getinventoryalerts?days=30")
            .then(res => res.json())
            .then(data => {
                if (!data || !Array.isArray(data.reorder)) return
                setReorder(data.reorder.length)
                setExpiring((data.expiring?.length ?? 0) + (data.to_dispose?.length ?? 0))
            })
            .catch(() => {})
        return () => clearInterval(timer)
    }, [loadCounts])

    const count = (n: number | null, one: string, many: string) => n === null ? "…" : `${n} ${n === 1 ? one : many}`
    const tiles: Tile[] = [
        {
            to: "/patients#clinic-now", icon: "bi-people", title: "Clinic queue",
            detail: `${count(waiting, "waiting", "waiting")} · ${count(beingSeen, "being seen", "being seen")}`,
            tone: waiting ? "amber" : undefined,
        },
        { to: "/patients?add=1", icon: "bi-person-plus", title: "Add a patient", detail: "Register a student or visitor" },
        { to: "/addappointment", icon: "bi-calendar-plus", title: "New appointment", detail: "Book a check-up or follow-up" },
        {
            to: "/inventory", icon: "bi-box-seam", title: "Medicine stock",
            detail: reorder === null ? "…" : reorder || expiring
                ? `${count(reorder, "to reorder", "to reorder")} · ${count(expiring, "expiring", "expiring")}`
                : "All stocked",
            tone: reorder || expiring ? "red" : undefined,
        },
        { to: "/reports", icon: "bi-file-earmark-bar-graph", title: "Reports", detail: "Visits, stock and appointments" },
    ]

    const toneClass = { amber: "border-amber-200 bg-amber-50", red: "border-red-200 bg-red-50" }
    const iconTone = { amber: "bg-amber-100 text-amber-800", red: "bg-red-100 text-red-700" }

    return (
        <section aria-labelledby="quick-actions" className="mb-8">
            <h2 id="quick-actions" className="sr-only">Quick actions</h2>
            <CheckIn
                onQueued={loadCounts}
                onNewPatient={(studentId) => navigate(`/patients?add=1&queue=1&student=${encodeURIComponent(studentId)}`)}
            />
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 xl:grid-cols-5">
                {tiles.map(tile => (
                    <li key={tile.title}>
                        <Link to={tile.to}
                            className={`flex h-full items-center gap-3 rounded-2xl border px-4 py-3 no-underline shadow-card transition hover:-translate-y-0.5 hover:shadow-md ${tile.tone ? toneClass[tile.tone] : "border-sage-200 bg-white"}`}>
                            <span aria-hidden="true"
                                className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${tile.tone ? iconTone[tile.tone] : "bg-leaf-50 text-brand-800"}`}>
                                <i className={`bi ${tile.icon}`} />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-brand-900">{tile.title}</span>
                                <span className="block truncate text-xs text-sage-500">{tile.detail}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    )
}
