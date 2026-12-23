import React from "react"
import { withUnit } from "../inventory"
import type { MedicineCheck, MedicineRow, MedicineWarning } from "../medicineCheck"
import { localDateTime } from "../visitOutcomes"
import { LogAllergies, LogField, LogSection, lineInput, lineTextarea } from "./clinicform"

// Ruled lines like the rest of the form, not boxes.
const boxInput = lineInput

export interface MedicineChoice { supply_id: number; supply_name: string; unit?: string | null; available_stock: number; auto_deduct: number | boolean }

/**
 * The body of the clinic log form, shared by Record and Edit visit: the visit, vital signs,
 * complaint, assessment, treatment with medicines given, and remarks, as numbered parts.
 */
export default function VisitFields({ details, onChange, services, staff, medicines, rows, onRowsChange, check, allergies, extraService }: {
    details: Record<string, any>
    onChange: (patch: Record<string, any>) => void
    services: { service_id: number; service_name: string }[]
    staff: { staff_id: number; first_name: string; last_name: string; is_active?: number }[]
    medicines: MedicineChoice[]
    rows: MedicineRow[]
    onRowsChange: (rows: MedicineRow[]) => void
    check: MedicineCheck
    allergies: { allergy_name: string }[]
    /** Shown under the service picker, e.g. a way to add a new service. */
    extraService?: React.ReactNode
}) {
    const value = (key: string) => details?.[key] ?? ""
    const vital = (key: string, label: string, unit: string, placeholder: string, inputMode: "decimal" | "text" = "decimal") => (
        <LogField label={label} htmlFor={`visit-${key}`} unit={unit}>
            <input id={`visit-${key}`} inputMode={inputMode} className={lineInput} value={value(key)} placeholder={placeholder}
                onChange={(e) => onChange({ [key]: e.target.value })} />
        </LogField>
    )
    return (
        <>
            <LogAllergies allergies={allergies.map(a => a.allergy_name)} />

            <LogSection number={1} title="Visit">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <LogField label="Type of visit" htmlFor="visit-service" required>
                            <select id="visit-service" className={lineInput} value={value("service_id")}
                                onChange={(e) => onChange({ service_id: parseInt(e.target.value, 10) })}>
                                {services.map(s => <option key={s.service_id} value={s.service_id}>{s.service_name}</option>)}
                            </select>
                        </LogField>
                        {extraService}
                    </div>
                    <LogField label="Attended by" htmlFor="visit-staff" required>
                        <select id="visit-staff" className={lineInput} value={value("staff_id")}
                            onChange={(e) => onChange({ staff_id: parseInt(e.target.value, 10) })}>
                            {staff.map(p => (
                                <option key={p.staff_id} value={p.staff_id}>
                                    {p.first_name} {p.last_name}{p.is_active === 0 ? " (left)" : ""}
                                </option>
                            ))}
                        </select>
                    </LogField>
                </div>
            </LogSection>

            <LogSection number={2} title="Vital signs" note="Leave blank if not taken">
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
                    {vital("temperature", "Temperature", "°C", "37.0")}
                    {vital("blood_pressure", "Blood pressure", "mmHg", "110/70", "text")}
                    {vital("pulse_rate", "Pulse rate", "bpm", "80")}
                    {vital("respiratory_rate", "Resp. rate", "/min", "18")}
                    {vital("weight", "Weight", "kg", "42")}
                </div>
            </LogSection>

            <LogSection number={3} title="Chief complaint">
                <LogField label="What brought the student in" htmlFor="visit-complaint" required>
                    <input id="visit-complaint" className={lineInput} value={value("complaint")} placeholder="e.g. Headache, fever, sprained ankle"
                        onChange={(e) => onChange({ complaint: e.target.value })} />
                </LogField>
            </LogSection>

            <LogSection number={4} title="Assessment / findings">
                <label htmlFor="visit-assessment" className="sr-only">Assessment or findings</label>
                <textarea id="visit-assessment" rows={2} className={lineTextarea} value={value("assessment")}
                    onChange={(e) => onChange({ assessment: e.target.value })} />
            </LogSection>

            <LogSection number={5} title="Intervention / treatment">
                <label htmlFor="visit-treatment" className="sr-only">Intervention or treatment</label>
                <textarea id="visit-treatment" rows={2} className={lineTextarea} value={value("treatment")}
                    onChange={(e) => onChange({ treatment: e.target.value })} />
                <p className="m-0 mb-2 mt-4 text-[10px] font-semibold uppercase tracking-wider text-sage-500">Medicines given</p>
                <MedicineRows medicines={medicines} rows={rows} onChange={onRowsChange} check={check} visitDatetime={value("visit_datetime")} />
            </LogSection>

            <LogSection number={6} title="Remarks">
                <label htmlFor="visit-notes" className="sr-only">Remarks</label>
                <textarea id="visit-notes" rows={2} className={lineTextarea} value={value("notes")}
                    onChange={(e) => onChange({ notes: e.target.value })} />
            </LogSection>
        </>
    )
}

function counted(medicine?: MedicineChoice) {
    return Boolean(medicine && Number(medicine.auto_deduct))
}

const smallLabel = "block text-[10px] font-semibold uppercase tracking-wider text-sage-500"

function MedicineRows({ medicines, rows, onChange, check, visitDatetime }: {
    medicines: MedicineChoice[]
    rows: MedicineRow[]
    onChange: (rows: MedicineRow[]) => void
    check: MedicineCheck
    visitDatetime: string
}) {
    if (!medicines.length && !rows.length) {
        return <p className="m-0 text-sm text-sage-500">No medicines are in stock.</p>
    }
    function update(index: number, patch: Partial<MedicineRow>) {
        onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
    }
    function choose(index: number, supplyId: number) {
        const medicine = medicines.find(m => m.supply_id === supplyId)
        // Items not counted one by one (a bottle, a tube) are recorded without a quantity.
        // A dose or reason written for the medicine before does not carry over.
        update(index, {
            supply_id: supplyId || null, supply_name: medicine?.supply_name, auto_deduct: counted(medicine),
            quantity: counted(medicine) ? rows[index].quantity || 1 : 0, dose: "", override_reason: "",
        })
    }
    function add() {
        // Now, unless this is a visit from another day being written up or corrected.
        const now = localDateTime()
        const given_at = !visitDatetime || visitDatetime.slice(0, 10) === now.slice(0, 10) ? now : visitDatetime
        onChange([...rows, { supply_id: null, quantity: 0, dose: "", given_at, override_reason: "" }])
    }
    return (
        <div className="space-y-2">
            {rows.map((row, index) => {
                const medicine = medicines.find(m => m.supply_id === Number(row.supply_id))
                const isCounted = medicine ? counted(medicine) : Boolean(Number(row.auto_deduct))
                const warnings = check.forRow(index)
                return (
                    <div key={index} className="border-b border-sage-200 pb-3">
                        <div className="flex flex-wrap items-end gap-2">
                            <div className="min-w-[12rem] flex-1">
                                <label htmlFor={`med-${index}`} className={smallLabel}>Medicine</label>
                                <select id={`med-${index}`} className={boxInput} value={row.supply_id ?? ""} onChange={(e) => choose(index, Number(e.target.value))}>
                                    <option value="">Choose a medicine</option>
                                    {row.supply_id && !medicine && <option value={row.supply_id}>{row.supply_name || "Saved medicine"} (none left)</option>}
                                    {medicines.map(m => (
                                        <option key={m.supply_id} value={m.supply_id}>{m.supply_name} ({withUnit(m.available_stock, m.unit)} left)</option>
                                    ))}
                                </select>
                            </div>
                            {!row.supply_id ? null : isCounted ? (
                                <div className="w-24">
                                    <label htmlFor={`med-qty-${index}`} className={smallLabel}>How many</label>
                                    <input id={`med-qty-${index}`} type="number" min={1} max={medicine?.available_stock} className={boxInput} value={row.quantity}
                                        onChange={(e) => {
                                            const n = parseInt(e.target.value, 10)
                                            update(index, { quantity: Number.isNaN(n) ? 1 : Math.max(1, Math.min(n, medicine?.available_stock ?? n)) })
                                        }} />
                                </div>
                            ) : (
                                <p className="m-0 w-24 pb-2 text-xs text-sage-500">Not counted</p>
                            )}
                            <button type="button" onClick={() => onChange(rows.filter((_, i) => i !== index))} aria-label={`Remove ${medicine?.supply_name || row.supply_name || "medicine"}`}
                                className="flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-sm text-red-600 transition hover:bg-red-50">
                                <i className="bi bi-trash" aria-hidden="true" />
                            </button>
                        </div>
                        {row.supply_id && (
                            <div className="mt-2 flex flex-wrap gap-2">
                                <div className="min-w-[10rem] flex-1">
                                    <label htmlFor={`med-dose-${index}`} className={smallLabel}>Dose</label>
                                    <input id={`med-dose-${index}`} className={boxInput} maxLength={80} value={row.dose ?? ""} placeholder="e.g. 500 mg, 5 mL, thin layer"
                                        onChange={(e) => update(index, { dose: e.target.value })} />
                                </div>
                                <div className="w-52">
                                    <label htmlFor={`med-time-${index}`} className={smallLabel}>Time given</label>
                                    <input id={`med-time-${index}`} type="datetime-local" className={boxInput} value={(row.given_at ?? "").slice(0, 16).replace(" ", "T")}
                                        onChange={(e) => update(index, { given_at: e.target.value })} />
                                </div>
                            </div>
                        )}
                        <div aria-live="polite">
                            {warnings.length > 0 && (
                                <MedicineWarnings warnings={warnings} id={`med-reason-${index}`} reason={row.override_reason ?? ""}
                                    onReason={(override_reason) => update(index, { override_reason })} />
                            )}
                        </div>
                    </div>
                )
            })}
            {check.failed && (
                <p role="status" className="m-0 text-xs text-amber-800">
                    Could not check these medicines just now. Check allergies and earlier doses yourself; they are checked again when you save.
                </p>
            )}
            {medicines.length > 0 && (
                <button type="button" onClick={add}
                    className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1.5 text-sm font-semibold text-brand-800 transition hover:bg-brand-50">
                    <i className="bi bi-plus-lg" aria-hidden="true" /> Add a medicine
                </button>
            )}
        </div>
    )
}

const WARNING_TONES = {
    allergy: { box: "bg-red-50 text-red-800", icon: "bi-exclamation-octagon-fill" },
    repeat: { box: "bg-amber-50 text-amber-900", icon: "bi-clock-history" },
    info: { box: "bg-sage-50 text-sage-700", icon: "bi-info-circle" },
}

/** What the safety check found for one medicine, and room to say why it is given anyway. */
function MedicineWarnings({ warnings, id, reason, onReason }: {
    warnings: MedicineWarning[]
    id: string
    reason: string
    onReason: (reason: string) => void
}) {
    return (
        <div className="mt-2 space-y-1.5">
            {warnings.map((warning, i) => {
                const tone = WARNING_TONES[warning.level === "info" ? "info" : warning.kind]
                return (
                    <p key={i} className={`m-0 flex gap-2 rounded-sm px-3 py-2 text-[13px] ${tone.box}`}>
                        <i className={`bi ${tone.icon} mt-px`} aria-hidden="true" /><span>{warning.message}</span>
                    </p>
                )
            })}
            {warnings.some(w => w.needs_reason) && (
                <div>
                    <label htmlFor={id} className={smallLabel}>Reason for giving it anyway <span className="text-red-600" aria-hidden="true">*</span></label>
                    <input id={id} required className={boxInput} maxLength={300} value={reason} placeholder="e.g. Doctor confirmed it is safe for this student"
                        onChange={(e) => onReason(e.target.value)} />
                </div>
            )}
        </div>
    )
}
