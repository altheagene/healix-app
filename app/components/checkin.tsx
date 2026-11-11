import React from "react"
import { apiFetch } from "../api"
import { notify } from "../notify"

/** Puts a patient in today's waiting line. Says why if they are already in it or being seen. */
export async function addToQueue(patientId: number | string, reason: string): Promise<boolean> {
    const response = await apiFetch("/addtoqueue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: patientId, reason }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) {
        notify(result.error || "Could not add them to the queue.", "error")
        return false
    }
    return true
}

/**
 * The front desk types or scans a student's ID (and, if they like, why they came):
 * the student joins the waiting line on Clinic now. A student not yet a patient is
 * registered first, from the school roster, and then joins the line.
 */
export default function CheckIn({ onQueued, onNewPatient }: {
    onQueued: () => void
    onNewPatient: (studentId: string) => void
}) {
    const [studentId, setStudentId] = React.useState("")
    const [reason, setReason] = React.useState("")
    const [message, setMessage] = React.useState<{ text: string; studentId?: string } | null>(null)
    const [busy, setBusy] = React.useState(false)
    const idField = React.useRef<HTMLInputElement>(null)

    async function checkIn(event: React.FormEvent) {
        event.preventDefault()
        const id = studentId.trim()
        if (!id) return
        setBusy(true)
        setMessage(null)
        try {
            const result = await apiFetch(`/checkin?student_id=${encodeURIComponent(id)}`).then(res => res.json())
            if (result?.status === "patient") {
                const { patient } = result
                if (await addToQueue(patient.patient_id, reason.trim())) {
                    notify(`${patient.first_name} ${patient.last_name} is in the queue.`)
                    onQueued()
                }
                setStudentId("")
                setReason("")
                // Ready for the next student in line.
                idField.current?.focus()
            } else if (result?.status === "student") {
                setStudentId("")
                setReason("")
                onNewPatient(id)
            } else if (result?.status === "not_found") {
                setMessage({ text: `No patient or student found with ID ${id}.`, studentId: id })
            }
        } finally {
            setBusy(false)
        }
    }

    const field = "min-w-0 rounded-xl border border-brand-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
    return (
        // Wraps, so the "not found" notice gets its own line instead of squeezing the ID box.
        <form onSubmit={checkIn} className="mb-6 flex flex-col gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex flex-shrink-0 items-center gap-3">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-800 text-white">
                    <i className="bi bi-upc-scan" aria-hidden="true" />
                </div>
                <div>
                    <p className="m-0 text-sm font-semibold text-brand-950">Check in a student</p>
                    <p className="m-0 text-xs text-brand-900/70">Scan or type their ID to add them to the queue.</p>
                </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:min-w-[22rem] sm:flex-row sm:items-center">
                <label htmlFor="checkin-id" className="sr-only">Student ID</label>
                <input
                    id="checkin-id"
                    ref={idField}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Student ID"
                    value={studentId}
                    onChange={(e) => { setStudentId(e.target.value); setMessage(null) }}
                    className={`${field} sm:w-40`}
                />
                <label htmlFor="checkin-reason" className="sr-only">Reason for visit (optional)</label>
                <input
                    id="checkin-reason"
                    type="text"
                    autoComplete="off"
                    maxLength={200}
                    placeholder="Reason (optional), e.g. headache"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className={`${field} flex-1`}
                />
                <button
                    type="submit"
                    disabled={busy || !studentId.trim()}
                    className="flex-shrink-0 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-900 disabled:opacity-50"
                >
                    {busy ? "Adding..." : "Add to queue"}
                </button>
            </div>
            {message && (
                <p role="status" className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 sm:basis-full">
                    <i className="bi bi-exclamation-circle text-amber-700" aria-hidden="true" />
                    <span>{message.text}</span>
                    <button type="button" onClick={() => { setMessage(null); onNewPatient(message.studentId || "") }}
                        className="font-semibold text-brand-800 underline hover:text-brand-900">
                        Add them as a new patient
                    </button>
                </p>
            )}
        </form>
    )
}
