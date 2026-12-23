import { apiFetch } from "../api"
import React from "react"
import { ADVICE, ADVICE_FOR_DISPOSITION, EXCUSED_FROM, excuseSlipReport, slipNumber, type ExcuseSlip } from "../excuseSlips"
import { visitDateParts } from "../visitOutcomes"
import { ModalForm } from "./form"
import Modal from "./modal"
import { LogChoices, LogField, LogSection, LogSheet, lineInput } from "./clinicform"
import { PdfPreview } from "./pdfbutton"
import { notify } from "../notify"

/** The visit a slip is for. Any loaded visit row will do. */
export interface SlipVisit {
    visit_id: number
    disposition?: string | null
    first_name?: string | null
    last_name?: string | null
}

// Leaving school means the rest of the day; otherwise usually one class.
const LEAVES = new Set(["sent_home", "referred", "emergency"])

/** A tick box that can be one of several, like the boxes on the paper slip. */
function Tick({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: React.ReactNode }) {
    return (
        <label className="flex cursor-pointer items-center gap-2.5 rounded-sm px-1 py-1 text-sm text-sage-800 hover:bg-sage-50 focus-within:ring-2 focus-within:ring-brand-100">
            <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
            <span aria-hidden="true"
                className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-[1px] border-2 ${checked ? "border-brand-800 bg-brand-800 text-white" : "border-sage-400 bg-white"}`}>
                {checked && <i className="bi bi-check text-[13px] leading-none" />}
            </span>
            <span className={checked ? "font-semibold text-brand-900" : ""}>{children}</span>
        </label>
    )
}

/**
 * Issues a clinic excuse slip for a visit: what the student is excused from, as a small
 * paper for the instructor. It never carries the reason for the visit. Each slip is saved
 * with a number, and earlier slips for the visit can be printed again with that number.
 */
export default function ExcuseSlipDialog({ visit, onClose }: { visit: SlipVisit; onClose: () => void }) {
    const [slips, setSlips] = React.useState<ExcuseSlip[]>([])
    const [printing, setPrinting] = React.useState<ExcuseSlip[] | null>(null)
    const [saving, setSaving] = React.useState(false)
    const [error, setError] = React.useState("")
    const leaves = LEAVES.has(visit.disposition || "")
    const [excused, setExcused] = React.useState<string[]>(leaves ? ["rest_of_day"] : ["subject"])
    const [fields, setFields] = React.useState({
        subject: "", instructor: "", from_time: "", to_time: "", pe_until: "",
        advice: ADVICE_FOR_DISPOSITION[visit.disposition || ""] || "return_to_class",
    })
    const set = (patch: Partial<typeof fields>) => setFields(current => ({ ...current, ...patch }))
    const has = (key: string) => excused.includes(key)
    // Kept in the order the slip lists them.
    const toggle = (key: string, on: boolean) => setExcused(current =>
        Object.keys(EXCUSED_FROM).filter(k => (k === key ? on : current.includes(k))))

    React.useEffect(() => {
        apiFetch(`/excuseslips?visit_id=${visit.visit_id}`).then(res => res.json())
            .then(data => setSlips(Array.isArray(data) ? data : []))
    }, [visit.visit_id])

    async function save() {
        if (!excused.length) return setError("Tick what the student is excused from.")
        if (has("period") && (!fields.from_time || !fields.to_time)) return setError("Enter the times the student is excused from and to.")
        setSaving(true)
        setError("")
        const response = await apiFetch("/addexcuseslip", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ visit_id: visit.visit_id, excused_from: excused, ...fields }),
        }).catch(() => null)
        const result = await response?.json().catch(() => ({}))
        setSaving(false)
        if (!response?.ok || !result?.slip) return setError(result?.error || "Could not save the slip.")
        notify(`Excuse slip no. ${slipNumber(result.slip)} saved.`)
        setSlips(current => [result.slip, ...current])
        setPrinting([result.slip])
    }

    // Built once per print, so the preview does not redraw on every keystroke.
    const report = React.useMemo(() => (printing ? excuseSlipReport(printing) : null), [printing])
    const name = [visit.first_name, visit.last_name].filter(Boolean).join(" ")

    return (
        <>
        {report && <PdfPreview report={report} onClose={() => setPrinting(null)} />}
        <ModalForm title={name ? `Excuse slip for ${name}` : "Excuse slip"} onClose={onClose} onSubmit={save}
            submitLabel="Save and print" saving={saving} error={error} width={560} square>
            <p className="m-0 text-xs text-sage-500">
                A quarter-page slip for the instructor. It says what the student is excused from, never why they came.
            </p>
            <LogSheet>
                <LogSection number={1} title="Excused from">
                    <div className="space-y-2">
                        <div>
                            <Tick checked={has("subject")} onChange={(on) => toggle("subject", on)}>{EXCUSED_FROM.subject}</Tick>
                            {has("subject") && (
                                <div className="ml-7 mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <LogField label="Subject" htmlFor="slip-subject">
                                        <input id="slip-subject" className={lineInput} value={fields.subject} placeholder="e.g. Mathematics 8"
                                            onChange={(e) => set({ subject: e.target.value })} />
                                    </LogField>
                                    <LogField label="Instructor" htmlFor="slip-instructor">
                                        <input id="slip-instructor" className={lineInput} value={fields.instructor} placeholder="e.g. Mr. Reyes"
                                            onChange={(e) => set({ instructor: e.target.value })} />
                                    </LogField>
                                </div>
                            )}
                        </div>
                        <div>
                            <Tick checked={has("period")} onChange={(on) => toggle("period", on)}>Classes from a time to a time</Tick>
                            {has("period") && (
                                <div className="ml-7 mt-1 grid grid-cols-2 gap-3">
                                    <LogField label="From" htmlFor="slip-from" required>
                                        <input id="slip-from" type="time" className={lineInput} value={fields.from_time}
                                            onChange={(e) => set({ from_time: e.target.value })} />
                                    </LogField>
                                    <LogField label="To" htmlFor="slip-to" required>
                                        <input id="slip-to" type="time" className={lineInput} value={fields.to_time}
                                            onChange={(e) => set({ to_time: e.target.value })} />
                                    </LogField>
                                </div>
                            )}
                        </div>
                        <div>
                            <Tick checked={has("pe")} onChange={(on) => toggle("pe", on)}>{EXCUSED_FROM.pe}</Tick>
                            {has("pe") && (
                                <LogField label="Until" htmlFor="slip-pe" className="ml-7 mt-1 sm:w-1/2">
                                    <input id="slip-pe" className={lineInput} value={fields.pe_until} placeholder="e.g. Friday, or today only"
                                        onChange={(e) => set({ pe_until: e.target.value })} />
                                </LogField>
                            )}
                        </div>
                        <Tick checked={has("rest_of_day")} onChange={(on) => toggle("rest_of_day", on)}>{EXCUSED_FROM.rest_of_day}</Tick>
                    </div>
                </LogSection>
                <LogSection number={2} title="Advice">
                    <LogChoices name="slip-advice" value={fields.advice} onChange={(advice) => set({ advice })}
                        options={Object.entries(ADVICE)} />
                </LogSection>
                <LogSection number={3} title="Issued by">
                    <p className="m-0 text-[13px] text-sage-700">
                        Your name and role print under the signature line. Sign the paper before the student takes it.
                    </p>
                </LogSection>
            </LogSheet>

            {slips.length > 0 && (
                <div>
                    <p className="m-0 mb-1 text-[10px] font-semibold uppercase tracking-wider text-sage-500">Slips already issued for this visit</p>
                    <ul className="m-0 list-none divide-y divide-sage-100 rounded-sm border border-sage-200 p-0">
                        {slips.map(slip => (
                            <li key={slip.slip_id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                                <span className="font-mono font-semibold">No. {slipNumber(slip)}</span>
                                <span className="min-w-0 flex-1 truncate text-sage-500">
                                    {visitDateParts(slip.issued_at).time} · {slip.excused_from.map(key => EXCUSED_FROM[key] || key).join(", ")}
                                    {slip.issued_by_name ? ` · ${slip.issued_by_name}` : ""}
                                </span>
                                <button type="button" onClick={() => setPrinting([slip])}
                                    className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-50">
                                    <i className="bi bi-printer" aria-hidden="true" /> Reprint
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </ModalForm>
        </>
    )
}

const today = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}

/** Every slip issued today, to print several on one sheet (four to a page). */
export function TodaysSlips({ onClose }: { onClose: () => void }) {
    const [slips, setSlips] = React.useState<ExcuseSlip[] | null>(null)
    const [picked, setPicked] = React.useState<Set<number>>(new Set())
    const [printing, setPrinting] = React.useState(false)

    React.useEffect(() => {
        apiFetch(`/excuseslips?date=${today()}`).then(res => res.json()).then(data => {
            const list: ExcuseSlip[] = Array.isArray(data) ? data : []
            setSlips(list)
            setPicked(new Set(list.map(slip => slip.slip_id)))
        })
    }, [])

    // Oldest first on the sheet, in the order they were issued.
    const chosen = React.useMemo(() => (slips || []).filter(slip => picked.has(slip.slip_id)).reverse(), [slips, picked])
    const report = React.useMemo(() => (printing && chosen.length ? excuseSlipReport(chosen) : null), [printing, chosen])
    const flip = (id: number, on: boolean) => setPicked(current => {
        const next = new Set(current)
        if (on) next.add(id)
        else next.delete(id)
        return next
    })

    return (
        <Modal title="Today's excuse slips" onClose={onClose} width={520} square>
            {report && <PdfPreview report={report} onClose={() => setPrinting(false)} />}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {!slips ? <p className="m-0 text-sm text-sage-500">Loading...</p>
                    : slips.length === 0 ? <p className="m-0 text-sm text-sage-500">No slips have been issued today.</p>
                        : (
                            <ul className="m-0 list-none divide-y divide-sage-100 rounded-sm border border-sage-200 p-0">
                                {slips.map(slip => (
                                    <li key={slip.slip_id} className="px-2 py-1">
                                        <Tick checked={picked.has(slip.slip_id)} onChange={(on) => flip(slip.slip_id, on)}>
                                            <span className="font-mono">No. {slipNumber(slip)}</span>
                                            {" · "}{slip.last_name}, {slip.first_name}
                                            <span className="font-normal text-sage-500"> · {visitDateParts(slip.issued_at).time}</span>
                                        </Tick>
                                    </li>
                                ))}
                            </ul>
                        )}
            </div>
            <div className="flex flex-shrink-0 items-center justify-between gap-2 border-t border-sage-100 px-5 py-3">
                <p className="m-0 text-xs text-sage-500">{chosen.length ? `${chosen.length} picked · ${Math.ceil(chosen.length / 4)} sheet${chosen.length > 4 ? "s" : ""}` : "None picked"}</p>
                <button type="button" disabled={!chosen.length} onClick={() => setPrinting(true)}
                    className="inline-flex items-center gap-2 rounded-sm bg-brand-800 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50">
                    <i className="bi bi-printer" aria-hidden="true" /> Print picked
                </button>
            </div>
        </Modal>
    )
}
