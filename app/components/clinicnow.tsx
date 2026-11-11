import { apiFetch } from "../api";
import React from "react"
import { Link, useNavigate } from "react-router"
import { notify } from "../notify"
import { STAFF_ROLE_NAME } from "../roles"
import { durationLabel, telHref } from "../visitOutcomes"
import { NotifyParentDialog, type OpenVisit, VisitOutcomeDialog } from "./visitoutcome"
import ExcuseSlipDialog, { TodaysSlips } from "./excuseslip"

interface BoardRow extends OpenVisit {
    patient_id: number
    student_id?: string
    complaint?: string
    service_name?: string
    time_in: string
    minutes_in_clinic: number | null
    allergies?: string | null
    notified_method?: string | null
}

interface QueueRow {
    queue_id: number
    patient_id: number
    first_name: string
    last_name: string
    student_id?: string
    reason?: string | null
    status: "waiting" | "seeing"
    arrived_at: string
    minutes_waiting: number | null
    allergies?: string | null
    called_by_name?: string | null
}

// Longer than this and someone should check why the student is still here.
const LONG_STAY_MINUTES = 60
// Waiting longer than this is flagged, so no one is left in the line.
const LONG_WAIT_MINUTES = 20

const pill = "rounded-full border border-sage-200 px-3 py-1.5 text-xs font-medium text-sage-700 hover:bg-sage-50"
const primaryPill = "rounded-full bg-brand-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-900"

function StatusBadge({ status }: { status: "waiting" | "seeing" }) {
    return status === "waiting"
        ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Waiting</span>
        : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Being seen</span>
}

function AllergyBadge({ allergies }: { allergies?: string | null }) {
    if (!allergies) return null
    return (
        <span title={`Allergies: ${allergies}`} className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
            <i className="bi bi-exclamation-octagon-fill" aria-hidden="true" /> {allergies}
        </span>
    )
}

/**
 * Everyone in the clinic: first the waiting line (checked in at the front desk, not yet
 * seen), then everyone being seen, until their visit has an outcome. No student is
 * forgotten in the line or on a cot.
 */
export default function ClinicNow({ reloadKey = 0 }: { reloadKey?: number }) {
    const isClinician = (typeof window !== "undefined" ? localStorage.getItem("role") : null) !== STAFF_ROLE_NAME
    const navigate = useNavigate()
    const [rows, setRows] = React.useState<BoardRow[]>([])
    const [queue, setQueue] = React.useState<QueueRow[]>([])
    const [closing, setClosing] = React.useState<BoardRow | null>(null)
    const [notifying, setNotifying] = React.useState<BoardRow | null>(null)
    const [slipFor, setSlipFor] = React.useState<BoardRow | null>(null)
    const [todaysSlips, setTodaysSlips] = React.useState(false)

    const load = React.useCallback(() => {
        apiFetch("/clinicnow")
            .then(res => res.json())
            .then(data => setRows(Array.isArray(data) ? data : []))
        apiFetch("/clinicqueue")
            .then(res => res.json())
            .then(data => setQueue(Array.isArray(data) ? data : []))
    }, [])

    async function post(path: string, queueId: number) {
        const response = await apiFetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ queue_id: queueId }),
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success) notify(result.error || "That did not work. Try again.", "error")
        load()
        return response.ok && result.success ? result : null
    }

    // Takes the student in and opens their record with a new visit ready to fill in.
    async function seeNow(row: QueueRow) {
        if (await post("/callpatient", row.queue_id)) navigate(`/patientdetails/${row.patient_id}?visit=new`)
    }

    async function removeFromQueue(row: QueueRow) {
        if (!window.confirm(`Take ${row.first_name} ${row.last_name} off the queue? Use this if they left before being seen.`)) return
        if (await post("/leavequeue", row.queue_id)) notify(`${row.first_name} ${row.last_name} is off the queue.`)
    }

    const waiting = queue.filter(row => row.status === "waiting")
    const total = queue.length + rows.length

    React.useEffect(() => {
        load()
        const timer = setInterval(load, 60_000)
        return () => clearInterval(timer)
    }, [load, reloadKey])

    return (
        <section aria-labelledby="clinic-now" className="mb-6 rounded-2xl border border-sage-200 bg-white shadow-card">
            {closing && <VisitOutcomeDialog visit={closing} onClose={() => setClosing(null)} onDone={() => { setClosing(null); load() }} />}
            {slipFor && <ExcuseSlipDialog visit={slipFor} onClose={() => setSlipFor(null)} />}
            {todaysSlips && <TodaysSlips onClose={() => setTodaysSlips(false)} />}
            {notifying && <NotifyParentDialog visit={notifying} onClose={() => setNotifying(null)} onDone={() => { setNotifying(null); load() }} />}

            <div className="flex items-center justify-between border-b border-sage-200 px-5 py-3">
                <h2 id="clinic-now" className="m-0 flex items-center gap-2 text-sm font-semibold">
                    <span className={`h-2.5 w-2.5 rounded-full ${total ? "bg-emerald-500" : "bg-sage-300"}`} aria-hidden="true" />
                    In the clinic now
                    <span className="rounded-full bg-sage-100 px-2 py-0.5 text-xs font-medium text-sage-600">{total}</span>
                    {waiting.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{waiting.length} waiting</span>
                    )}
                </h2>
                <div className="flex items-center gap-4">
                    <button type="button" onClick={() => setTodaysSlips(true)} className="text-xs font-medium text-brand-800 hover:underline">
                        Today's excuse slips
                    </button>
                    <button type="button" onClick={load} className="text-xs font-medium text-brand-800 hover:underline">Refresh</button>
                </div>
            </div>

            {total === 0 ? (
                <p className="m-0 px-5 py-4 text-sm text-sage-400">No one is in the clinic right now.</p>
            ) : (
                <ul className="m-0 list-none divide-y divide-sage-100 p-0">
                    {queue.map(row => {
                        const position = row.status === "waiting" ? waiting.indexOf(row) + 1 : null
                        const long = row.status === "waiting" && (row.minutes_waiting ?? 0) >= LONG_WAIT_MINUTES
                        return (
                            <li key={`q${row.queue_id}`} className={`flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center ${long ? "bg-amber-50/60" : ""}`}>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        {position && (
                                            <span aria-label={`Number ${position} in line`}
                                                className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800">
                                                {position}
                                            </span>
                                        )}
                                        <Link to={`/patientdetails/${row.patient_id}`} className="font-semibold text-sage-900 no-underline hover:underline">
                                            {row.first_name} {row.last_name}
                                        </Link>
                                        {row.student_id && <span className="text-xs text-sage-400">{row.student_id}</span>}
                                        <StatusBadge status={row.status} />
                                        <AllergyBadge allergies={row.allergies} />
                                    </div>
                                    <p className="m-0 mt-0.5 text-xs text-sage-500">
                                        {row.reason || "No reason given"} · arrived {row.arrived_at.slice(11, 16)}
                                        {row.status === "waiting" ? (
                                            <>{" "}<span className={long ? "font-semibold text-amber-800" : ""}>(waiting {durationLabel(row.minutes_waiting)})</span></>
                                        ) : row.called_by_name ? ` · with ${row.called_by_name}` : ""}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => removeFromQueue(row)} className={pill}>Left</button>
                                    {isClinician && (row.status === "waiting" ? (
                                        <button type="button" onClick={() => seeNow(row)} className={primaryPill}>See now</button>
                                    ) : (
                                        <Link to={`/patientdetails/${row.patient_id}?visit=new`} className={`${primaryPill} no-underline`}>Log visit</Link>
                                    ))}
                                </div>
                            </li>
                        )
                    })}
                    {rows.map(row => {
                        const long = (row.minutes_in_clinic ?? 0) >= LONG_STAY_MINUTES
                        return (
                            <li key={row.visit_id} className={`flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center ${long ? "bg-amber-50/60" : ""}`}>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <Link to={`/patientdetails/${row.patient_id}`} className="font-semibold text-sage-900 no-underline hover:underline">
                                            {row.first_name} {row.last_name}
                                        </Link>
                                        {row.student_id && <span className="text-xs text-sage-400">{row.student_id}</span>}
                                        <StatusBadge status="seeing" />
                                        <AllergyBadge allergies={row.allergies} />
                                    </div>
                                    <p className="m-0 mt-0.5 text-xs text-sage-500">
                                        {row.complaint || row.service_name || "Visit"} · in since {row.time_in.slice(11, 16)}
                                        {" "}<span className={long ? "font-semibold text-amber-800" : ""}>({durationLabel(row.minutes_in_clinic)})</span>
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {row.parent_notified ? (
                                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                                            <i className="bi bi-check-circle-fill" aria-hidden="true" /> Parent notified
                                        </span>
                                    ) : (
                                        <>
                                            {row.emergency_contact_phone && (
                                                <a href={telHref(row.emergency_contact_phone)} className="inline-flex items-center gap-1 rounded-full border border-sage-200 px-3 py-1.5 text-xs font-medium text-sage-700 no-underline hover:bg-sage-50">
                                                    <i className="bi bi-telephone" aria-hidden="true" /> Call parent
                                                </a>
                                            )}
                                            <button type="button" onClick={() => setNotifying(row)}
                                                className="rounded-full border border-sage-200 px-3 py-1.5 text-xs font-medium text-sage-700 hover:bg-sage-50">
                                                Mark notified
                                            </button>
                                        </>
                                    )}
                                    <button type="button" onClick={() => setSlipFor(row)} className={pill}>Excuse slip</button>
                                    {isClinician && (
                                        <button type="button" onClick={() => setClosing(row)}
                                            className="rounded-full bg-brand-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-900">
                                            Close visit
                                        </button>
                                    )}
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
        </section>
    )
}
