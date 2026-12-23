import { apiFetch } from "../api";
import React from "react";
import Modal from "./modal";
import { DISPOSITIONS, NOTIFY_METHODS, visitDateParts } from "../visitOutcomes";
import { PdfPreview } from "./pdfbutton";
import { clinicLogReport } from "../clinicLogPdf";
import { LogAllergies, LogSection, LogSheet, LogSheetHeader } from "./clinicform";
import ExcuseSlipDialog from "./excuseslip";

/**
 * Details of one visit. Pass `visit` when the full record is already loaded (the patient
 * page), or `visitId` to load it (the Visit Records list carries no notes or vitals).
 */
export default function ViewVisit(props: { visit?: any; visitId?: number; patient?: any; hideForm: () => void }) {
  const [visitInfo, setVisitInfo] = React.useState<any>(props.visit ?? null);
  const [medicationDetails, setMedicationDetails] = React.useState<any[]>([]);
  const [error, setError] = React.useState("");
  const [printing, setPrinting] = React.useState(false);
  const [slipping, setSlipping] = React.useState(false);
  const [allergies, setAllergies] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (props.visit) {
      setVisitInfo(props.visit);
    } else if (props.visitId) {
      apiFetch(`/getvisit?idnum=${props.visitId}`).then(async res => {
        const data = await res.json();
        if (res.ok && data.visit_id) setVisitInfo(data);
        else setError(data.error || "Could not load this visit.");
      });
    }
  }, [props.visit, props.visitId]);

  React.useEffect(() => {
    if (visitInfo?.visit_id) {
      apiFetch(`/getmedicationdetails?idnum=${visitInfo.visit_id}`)
        .then(res => res.json())
        .then(data => setMedicationDetails(Array.isArray(data) ? data : []));
    }
  }, [visitInfo?.visit_id]);

  React.useEffect(() => {
    if (!visitInfo?.patient_id) return
    apiFetch(`/getpatientallergies?idnum=${visitInfo.patient_id}`).then(res => res.json())
      .then(data => setAllergies(Array.isArray(data) ? data.map((a: any) => a.allergy_name) : []));
  }, [visitInfo?.patient_id]);

  const when = visitDateParts(visitInfo?.visit_datetime);
  // The patient page passes the full record; the Visit Records list has what /getvisit sends.
  const report = () => clinicLogReport({
    ...visitInfo,
    weight: visitInfo.Weight ?? visitInfo.weight,
    temperature: visitInfo.Temperature ?? visitInfo.temperature,
    patient: props.patient ?? visitInfo,
    allergies,
    medicines: medicationDetails.map(m => ({ name: m.supply_name, quantity: m.quantity, dose: m.dose, given_at: m.given_at })),
  });

  const patient = props.patient ?? visitInfo
  const blank = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : String(value))
  const outcome = visitInfo?.disposition
    ? `${DISPOSITIONS[visitInfo.disposition] || visitInfo.disposition}${visitInfo.referred_to ? ` (${visitInfo.referred_to})` : ""}`
    : "Still in the clinic"
  const notified = visitInfo?.parent_notified
    ? `Yes, by ${(NOTIFY_METHODS[visitInfo.notified_method] || visitInfo.notified_method || "").toLowerCase()} at ${visitDateParts(visitInfo.notified_at).time}${visitInfo.notified_by ? ` (${visitInfo.notified_by})` : ""}`
    : "No"

  return (
    <Modal title="Visit details" onClose={props.hideForm} width={600} square>
      {printing && visitInfo && <PdfPreview report={report()} onClose={() => setPrinting(false)} />}
      {slipping && visitInfo && <ExcuseSlipDialog visit={{ ...patient, ...visitInfo }} onClose={() => setSlipping(false)} />}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
        {!visitInfo && !error && <p className="m-0 text-sm text-sage-500">Loading...</p>}

        {visitInfo && (
          <LogSheet>
            <LogSheetHeader formNo={visitInfo.visit_id} date={when.date}
              time={visitDateParts(visitInfo.time_in || visitInfo.visit_datetime).time} patient={patient} />

            <LogAllergies allergies={allergies} />

            <LogSection number={1} title="Visit">
              <dl className="m-0 grid grid-cols-2 gap-3">
                <Blank label="Type of visit" value={blank(visitInfo.service_name)} />
                <Blank label="Attended by" value={blank(visitInfo.staff_name)} />
              </dl>
            </LogSection>

            <LogSection number={2} title="Vital signs">
              <dl className="m-0 grid grid-cols-3 gap-3 sm:grid-cols-5">
                <Blank label="Temp." value={blank(visitInfo.Temperature ?? visitInfo.temperature)} unit="°C" />
                <Blank label="BP" value={blank(visitInfo.blood_pressure)} unit="mmHg" />
                <Blank label="Pulse" value={blank(visitInfo.pulse_rate)} unit="bpm" />
                <Blank label="Resp." value={blank(visitInfo.respiratory_rate)} unit="/min" />
                <Blank label="Weight" value={blank(visitInfo.Weight ?? visitInfo.weight)} unit="kg" />
              </dl>
            </LogSection>

            <LogSection number={3} title="Chief complaint"><Lines value={visitInfo.complaint} /></LogSection>
            <LogSection number={4} title="Assessment / findings"><Lines value={visitInfo.assessment} /></LogSection>
            <LogSection number={5} title="Intervention / treatment">
              <Lines value={visitInfo.treatment} />
              <p className="m-0 mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-sage-500">Medicines given</p>
              {medicationDetails.length > 0 ? (
                <ul className="m-0 list-none p-0 text-[13px]">
                  {medicationDetails.map((med, index) => {
                    const at = visitDateParts(med.given_at)
                    const given = [med.dose, at.time && `given ${at.date === when.date ? "" : `${at.date}, `}${at.time}`,
                      med.given_by_name && `by ${med.given_by_name}`].filter(Boolean).join(" · ")
                    return (
                      <li key={index} className="border-b border-sage-300 py-1">
                        <div className="flex">
                          <span className="flex-1">{med.supply_name}</span>
                          {med.quantity > 0 && <span className="font-mono">× {med.quantity}</span>}
                        </div>
                        {given && <p className="m-0 text-xs text-sage-600">{given}</p>}
                        {med.warning && (
                          <p className="m-0 mt-1 rounded-sm bg-amber-50 px-2 py-1 text-xs text-amber-900">
                            {med.warning} <span className="font-semibold">Given anyway: {med.override_reason}</span>
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="m-0 text-[13px] text-sage-400">None</p>}
            </LogSection>
            <LogSection number={6} title="Remarks"><Lines value={visitInfo.notes} /></LogSection>

            <LogSection number={7} title="Disposition">
              <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Blank label="Outcome" value={outcome} />
                <Blank label="Time out" value={blank(visitDateParts(visitInfo.time_out).time)} />
                {visitInfo.picked_up_by && <Blank label="Picked up by" value={visitInfo.picked_up_by} />}
                <Blank label="Parent notified" value={notified} />
              </dl>
            </LogSection>
          </LogSheet>
        )}
      </div>
      {visitInfo && (
        <div className="flex flex-shrink-0 justify-end gap-2 border-t border-sage-100 px-5 py-3">
          <button type="button" onClick={() => setSlipping(true)}
            className="inline-flex items-center gap-2 rounded-sm border border-sage-200 bg-white px-4 py-2 text-sm font-semibold text-sage-700 hover:bg-sage-50">
            <i className="bi bi-file-earmark-text" aria-hidden="true" /> Excuse slip
          </button>
          <button type="button" onClick={() => setPrinting(true)}
            className="inline-flex items-center gap-2 rounded-sm bg-brand-800 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            <i className="bi bi-printer" aria-hidden="true" /> Print log form
          </button>
        </div>
      )}
    </Modal>
  );
}

/** A filled-in blank: small label, the answer on a ruled line. */
function Blank({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-sage-500">{label}</dt>
      <dd className="m-0 flex items-end gap-1 border-b border-sage-300 py-0.5 text-[13px] text-sage-900">
        <span className="min-w-0 flex-1 break-words">{value}</span>
        {unit && value !== "—" && <span className="text-[11px] text-sage-500">{unit}</span>}
      </dd>
    </div>
  )
}

/** Free text written on ruled lines, or an empty line when nothing was written. */
function Lines({ value }: { value?: string | null }) {
  return (
    <p className="m-0 min-h-[28px] whitespace-pre-line bg-[repeating-linear-gradient(transparent,transparent_27px,#e3e9e5_28px)] text-[13px] leading-7 text-sage-900">
      {value?.trim() || <span className="text-sage-400">—</span>}
    </p>
  )
}
