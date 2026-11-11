import { apiFetch } from "../api";
import React from "react"
import { visitDateParts } from "../visitOutcomes"
import { ModalForm } from "./form"
import { LogSheet, LogSheetHeader } from "./clinicform"
import { PdfPreview } from "./pdfbutton"
import { clinicLogReport } from "../clinicLogPdf"
import VisitFields, { type MedicineChoice, type MedicineRow } from "./visitfields"
import { notify } from "../notify"

export default function EditRecord(props: any) {
  const [services, setServices] = React.useState<any[]>([])
  const [staff, setStaff] = React.useState<any[]>([])
  const [medicines, setMedicines] = React.useState<MedicineChoice[]>([])
  const [medications, setMedications] = React.useState<MedicineRow[]>([])
  const [allergies, setAllergies] = React.useState<any[]>([])
  const [details, setDetails] = React.useState<Record<string, any> | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const [printing, setPrinting] = React.useState(false)

  React.useEffect(() => {
    apiFetch(`/getallservices`).then(res => res.json()).then(data => setServices(Array.isArray(data) ? data : []))
    apiFetch(`/getstaffandcateg`).then(res => res.json()).then(data => setStaff(Array.isArray(data) ? data : []))
    apiFetch(`/getallmedicine`).then(res => res.json()).then(data => setMedicines(Array.isArray(data) ? data : []))
  }, [])

  React.useEffect(() => {
    const record = props.record
    if (!record) return
    setDetails({
      visit_id: record.visit_id,
      patient_id: record.patient_id,
      appointment_id: record.appointment_id,
      // The server takes these lower-case; older rows hold them capitalised.
      weight: record.Weight ?? record.weight ?? "",
      temperature: record.Temperature ?? record.temperature ?? "",
      blood_pressure: record.blood_pressure ?? "",
      pulse_rate: record.pulse_rate ?? "",
      respiratory_rate: record.respiratory_rate ?? "",
      visit_datetime: record.visit_datetime,
      service_id: record.service_id,
      staff_id: record.staff_id,
      notes: record.notes ?? "",
      complaint: record.complaint ?? "",
      assessment: record.assessment ?? "",
      treatment: record.treatment ?? "",
    })
    apiFetch(`/getpatientallergies?idnum=${record.patient_id}`).then(res => res.json())
      .then(data => setAllergies(Array.isArray(data) ? data : []))
    apiFetch(`/getmedicationdetails?idnum=${record.visit_id}`).then(res => res.json())
      .then(data => setMedications(Array.isArray(data) ? data.map((m: any) => ({ supply_id: m.supply_id, quantity: m.quantity, auto_deduct: m.auto_deduct })) : []))
  }, [props.record])

  async function save() {
    if (!details) return
    if (!details.complaint?.trim() && !details.notes?.trim()) return setError("Enter the chief complaint.")
    setSaving(true)
    setError("")
    // The visit and its medicines are updated together, all or nothing.
    const response = await apiFetch(`/updatevisitlog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...details, medications }),
    }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    setSaving(false)
    if (!response?.ok || !result?.success) {
      setError(result?.error || "Could not save the visit.")
      return
    }
    notify("Visit updated.")
    props.refetch()
    props.hideForm()
  }

  if (!details) return null
  const when = visitDateParts(details.visit_datetime)
  // Staff who have left still show here if they attended this visit.
  const staffChoices = staff.filter(p => p.is_active !== 0 || p.staff_id === details.staff_id)
  const staffMember = staff.find(p => p.staff_id === details.staff_id)
  const log = () => clinicLogReport({
    ...props.record, ...details,
    service_name: services.find(s => s.service_id === details.service_id)?.service_name,
    staff_name: staffMember ? `${staffMember.first_name} ${staffMember.last_name}` : props.record?.staff_name,
    patient: props.patient,
    allergies: allergies.map(a => a.allergy_name),
    medicines: medications.map(row => ({
      name: medicines.find(m => m.supply_id === Number(row.supply_id))?.supply_name || "", quantity: row.quantity || null,
    })),
  })
  return (
    <>
    {printing && <PdfPreview report={log()} onClose={() => setPrinting(false)} />}
    <ModalForm title="Edit visit" onClose={props.hideForm} onSubmit={save} submitLabel="Save changes" saving={saving}
      error={error} width={680} square
      footerStart={<button type="button" onClick={() => setPrinting(true)}
        className="inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">
        <i className="bi bi-printer" aria-hidden="true" /> Print form
      </button>}>
      <LogSheet>
      <LogSheetHeader formNo={details.visit_id} date={when.date} time={when.time} patient={props.patient} />
      <VisitFields details={details} onChange={(patch) => setDetails(current => ({ ...(current || {}), ...patch }))}
        services={services} staff={staffChoices} medicines={medicines} rows={medications} onRowsChange={setMedications}
        allergies={allergies} />
      </LogSheet>
    </ModalForm>
    </>
  )
}
