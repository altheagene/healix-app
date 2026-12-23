import { apiFetch } from "../api";
import { useParams } from "react-router"
import React from "react"
import { DISPOSITIONS, LEAVES_SCHOOL, localDateTime, visitDateParts } from "../visitOutcomes"
import 'bootstrap-icons/font/bootstrap-icons.css';
import { ModalForm, inputClass, secondaryButton } from "./form"
import { LogChoices, LogField, LogSection, LogSheet, LogSheetHeader, lineInput } from "./clinicform"
import { PdfPreview } from "./pdfbutton"
import { clinicLogReport, type ClinicLog } from "../clinicLogPdf"
import VisitFields, { type MedicineChoice } from "./visitfields"
import { medicineProblem, useMedicineCheck, type MedicineRow } from "../medicineCheck"
import { notify } from "../notify"

export default function AddRecord(props: any) {
    const { id } = useParams()
    const [services, setServices] = React.useState<any[]>([])
    const [staff, setStaff] = React.useState<any[]>([])
    const [medicines, setMedicines] = React.useState<MedicineChoice[]>([])
    const [medications, setMedications] = React.useState<MedicineRow[]>([])
    const [newService, setNewService] = React.useState("")
    const [addingService, setAddingService] = React.useState(false)
    const [saving, setSaving] = React.useState(false)
    const [error, setError] = React.useState("")
    const [printing, setPrinting] = React.useState(false)
    const [details, setDetails] = React.useState<Record<string, any>>({
        patient_id: id,
        appointment_id: null,
        weight: '',
        temperature: '',
        blood_pressure: '',
        pulse_rate: '',
        respiratory_rate: '',
        // Local clinic time; toISOString() gave UTC, hours off from the wall clock.
        visit_datetime: localDateTime(new Date()),
        service_id: 1,
        staff_id: 0,
        notes: '',
        complaint: '',
        assessment: '',
        treatment: '',
        // Empty means the student stays in the clinic and shows on the board.
        disposition: '',
        referred_to: '',
        picked_up_by: '',
    })
    const set = (patch: Record<string, any>) => setDetails(current => ({ ...current, ...patch }))
    const check = useMedicineCheck(details.patient_id, details.visit_datetime, medications)

    React.useEffect(() => {
        apiFetch(`/getallservices`).then(res => res.json()).then(data => {
            const list = Array.isArray(data) ? data : []
            setServices(list)
            if (list.length) setDetails(current => ({ ...current, service_id: list[0].service_id }))
        })
        apiFetch(`/getstaffandcateg`).then(res => res.json()).then(data => {
            // Staff who have left cannot attend new visits. The signed-in person attends by default.
            const list = Array.isArray(data) ? data.filter((person: any) => person.is_active !== 0) : []
            setStaff(list)
            const me = Number(localStorage.getItem("userid"))
            const pick = list.find((p: any) => p.staff_id === me) || list[0]
            if (pick) setDetails(current => ({ ...current, staff_id: pick.staff_id }))
        })
        apiFetch(`/getallmedicine`).then(res => res.json()).then(data => setMedicines(Array.isArray(data) ? data : []))
    }, [])

    async function addServiceInline() {
        const name = newService.trim()
        if (!name) return
        const res = await apiFetch(`/addservice`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ service_name: name })
        })
        const result = await res.json().catch(() => ({}))
        const refreshed = await apiFetch(`/getallservices`).then(r => r.json())
        setServices(Array.isArray(refreshed) ? refreshed : services)
        const created = result?.service_id ?? refreshed?.find?.((s: any) => s.service_name === name)?.service_id
        if (created) set({ service_id: created })
        setNewService("")
        setAddingService(false)
    }

    async function save() {
        // A visit needs a reason: the complaint, or failing that some notes.
        if (!details.complaint?.trim() && !details.notes?.trim()) return setError("Enter the chief complaint.")
        if ((details.disposition === "referred" || details.disposition === "emergency") && !details.referred_to?.trim()) {
            return setError(details.disposition === "emergency" ? "Say where the student was taken." : "Say where the student was referred.")
        }
        if (details.disposition === "sent_home" && !details.picked_up_by?.trim()) return setError("Say who picked the student up.")
        const problem = medicineProblem(medications, check)
        if (problem) return setError(problem)

        setSaving(true)
        setError("")
        const response = await apiFetch(`/addvisitlog`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // The visit and its medicines are saved together, all or nothing.
            body: JSON.stringify({ ...details, medications })
        }).catch(() => null)
        const result = await response?.json().catch(() => ({}))
        setSaving(false)
        if (!response?.ok || !result?.visit_id) {
            if (result?.warnings) check.show(result.warnings)
            setError(result?.error || "Could not save the visit.")
            return
        }
        notify(details.disposition ? "Visit saved." : "Visit saved. The student shows as in the clinic until you close it.")
        props.hideForm()
        props.refetch()
    }

    // The form as filled in so far, for printing; blanks print as lines to write on.
    function asLog(): ClinicLog {
        const staffMember = staff.find((p: any) => p.staff_id === details.staff_id)
        return {
            ...details,
            service_name: services.find((s: any) => s.service_id === details.service_id)?.service_name,
            staff_name: staffMember ? `${staffMember.first_name} ${staffMember.last_name}` : "",
            patient: props.patient,
            allergies: (props.allergies || []).map((a: any) => a.allergy_name),
            medicines: medications.map(row => {
                const medicine = medicines.find(m => m.supply_id === Number(row.supply_id))
                return { name: medicine?.supply_name || "", quantity: row.quantity || null, dose: row.dose, given_at: row.given_at }
            }),
        }
    }

    const when = visitDateParts(details.visit_datetime)
    const leavesWith = details.disposition === "emergency" ? "Taken to" : "Referred to"
    return (
        <>
        {printing && <PdfPreview report={clinicLogReport(asLog())} onClose={() => setPrinting(false)} />}
        <ModalForm title="Record a visit" onClose={props.hideForm} onSubmit={save} submitLabel="Save visit" saving={saving}
            error={error} width={680} square
            footerStart={<button type="button" onClick={() => setPrinting(true)}
                className="inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">
                <i className="bi bi-printer" aria-hidden="true" /> Print form
            </button>}>
            <LogSheet>
            <LogSheetHeader date={when.date} time={when.time} patient={props.patient} />

            <VisitFields details={details} onChange={set} services={services} staff={staff} medicines={medicines}
                rows={medications} onRowsChange={setMedications} check={check} allergies={props.allergies || []}
                extraService={addingService ? (
                    <div className="mt-2 flex gap-2">
                        <label htmlFor="new-service" className="sr-only">New service name</label>
                        <input id="new-service" className={inputClass} placeholder="New service name" value={newService} autoFocus
                            onChange={(e) => setNewService(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addServiceInline() } }} />
                        <button type="button" onClick={addServiceInline} className={`${secondaryButton} flex-shrink-0`}>Add</button>
                    </div>
                ) : (
                    <button type="button" onClick={() => setAddingService(true)}
                        className="mt-1.5 text-xs font-semibold text-brand-800 hover:underline">+ Add a service that isn't listed</button>
                )} />

            <LogSection number={7} title="Disposition" note="Leave as still in the clinic to close it later from the board">
                <LogChoices name="visit-outcome" value={details.disposition} onChange={(disposition) => set({ disposition })}
                    options={[["", "Still in the clinic"], ...Object.entries(DISPOSITIONS)]} />
                {(details.disposition === "referred" || details.disposition === "emergency" || LEAVES_SCHOOL.has(details.disposition)) && (
                    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {(details.disposition === "referred" || details.disposition === "emergency") && (
                            <LogField label={leavesWith} htmlFor="visit-referred" required>
                                <input id="visit-referred" className={lineInput} value={details.referred_to}
                                    placeholder={details.disposition === "emergency" ? "e.g. City General Hospital" : "e.g. Dentist, guidance office"}
                                    onChange={(e) => set({ referred_to: e.target.value })} />
                            </LogField>
                        )}
                        {LEAVES_SCHOOL.has(details.disposition) && (
                            <LogField label="Picked up by" htmlFor="visit-picked-up" required={details.disposition === "sent_home"}>
                                <input id="visit-picked-up" className={lineInput} value={details.picked_up_by} placeholder="e.g. Maria Cruz (mother)"
                                    onChange={(e) => set({ picked_up_by: e.target.value })} />
                            </LogField>
                        )}
                    </div>
                )}
            </LogSection>
            </LogSheet>
        </ModalForm>
        </>
    )
}
