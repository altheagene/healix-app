import React from "react"
import { withUnit } from "../inventory"
import { LogAllergies, LogField, LogSection, lineInput, lineTextarea } from "./clinicform"

// Ruled lines like the rest of the form, not boxes.
const boxInput = lineInput

export interface MedicineChoice { supply_id: number; supply_name: string; unit?: string | null; available_stock: number; auto_deduct: number | boolean }
export interface MedicineRow { supply_id: number | null; quantity: number; auto_deduct?: boolean | number }

/**
 * The body of the clinic log form, shared by Record and Edit visit: the visit, vital signs,
 * complaint, assessment, treatment with medicines given, and remarks, as numbered parts.
 */
export default function VisitFields({ details, onChange, services, staff, medicines, rows, onRowsChange, allergies, extraService }: {
    details: Record<string, any>
    onChange: (patch: Record<string, any>) => void
    services: { service_id: number; service_name: string }[]
    staff: { staff_id: number; first_name: string; last_name: string; is_active?: number }[]
    medicines: MedicineChoice[]
    rows: MedicineRow[]
    onRowsChange: (rows: MedicineRow[]) => void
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
                <MedicineRows medicines={medicines} rows={rows} onChange={onRowsChange} />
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

function MedicineRows({ medicines, rows, onChange }: { medicines: MedicineChoice[]; rows: MedicineRow[]; onChange: (rows: MedicineRow[]) => void }) {
    if (!medicines.length && !rows.length) {
        return <p className="m-0 text-sm text-sage-500">No medicines are in stock.</p>
    }
    function update(index: number, patch: Partial<MedicineRow>) {
        onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
    }
    function choose(index: number, supplyId: number) {
        const medicine = medicines.find(m => m.supply_id === supplyId)
        // Items not counted one by one (a bottle, a tube) are recorded without a quantity.
        update(index, { supply_id: supplyId, auto_deduct: counted(medicine), quantity: counted(medicine) ? rows[index].quantity || 1 : 0 })
    }
    return (
        <div className="space-y-2">
            {rows.map((row, index) => {
                const medicine = medicines.find(m => m.supply_id === Number(row.supply_id))
                return (
                    <div key={index} className="flex flex-wrap items-end gap-2 border-b border-sage-200 pb-2">
                        <div className="min-w-[12rem] flex-1">
                            <label htmlFor={`med-${index}`} className="block text-[10px] font-semibold uppercase tracking-wider text-sage-500">Medicine</label>
                            <select id={`med-${index}`} className={boxInput} value={row.supply_id ?? ""} onChange={(e) => choose(index, Number(e.target.value))}>
                                {medicines.map(m => (
                                    <option key={m.supply_id} value={m.supply_id}>{m.supply_name} ({withUnit(m.available_stock, m.unit)} left)</option>
                                ))}
                            </select>
                        </div>
                        {counted(medicine) ? (
                            <div className="w-28">
                                <label htmlFor={`med-qty-${index}`} className="block text-[10px] font-semibold uppercase tracking-wider text-sage-500">How many</label>
                                <input id={`med-qty-${index}`} type="number" min={1} max={medicine?.available_stock} className={boxInput} value={row.quantity}
                                    onChange={(e) => {
                                        const n = parseInt(e.target.value, 10)
                                        update(index, { quantity: Number.isNaN(n) ? 1 : Math.max(1, Math.min(n, medicine?.available_stock ?? n)) })
                                    }} />
                            </div>
                        ) : (
                            <p className="m-0 w-28 pb-2 text-xs text-sage-500">Not counted</p>
                        )}
                        <button type="button" onClick={() => onChange(rows.filter((_, i) => i !== index))} aria-label={`Remove ${medicine?.supply_name || "medicine"}`}
                            className="flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-sm text-red-600 transition hover:bg-red-50">
                            <i className="bi bi-trash" aria-hidden="true" />
                        </button>
                    </div>
                )
            })}
            {medicines.length > 0 && (
                <button type="button"
                    onClick={() => onChange([...rows, { supply_id: medicines[0].supply_id, auto_deduct: counted(medicines[0]), quantity: counted(medicines[0]) ? 1 : 0 }])}
                    className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1.5 text-sm font-semibold text-brand-800 transition hover:bg-brand-50">
                    <i className="bi bi-plus-lg" aria-hidden="true" /> Add a medicine
                </button>
            )}
        </div>
    )
}
