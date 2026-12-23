/*
 * The clinic log form as a printable A4 PDF: the same parts, in the same order, as the
 * Record a visit dialog (components/clinicform.tsx), drawn as boxes, ruled lines and tick
 * boxes so it reads like the paper form. Empty parts print as blanks to fill by hand, so
 * it also serves as a blank form. Black on white with thin lines and no filled areas,
 * so it prints cheaply on any printer.
 */
import type { jsPDF } from "jspdf"
import type { PdfReport } from "./pdf"
import { ageOn, gradeOf, patientName, type LogPatient } from "./components/clinicform"
import { DISPOSITIONS, NOTIFY_METHODS, visitDateParts } from "./visitOutcomes"

export interface ClinicLog {
    visit_id?: number | null
    visit_datetime?: string | null
    time_in?: string | null
    time_out?: string | null
    service_name?: string | null
    staff_name?: string | null
    temperature?: string | number | null
    blood_pressure?: string | null
    pulse_rate?: string | number | null
    respiratory_rate?: string | number | null
    weight?: string | number | null
    complaint?: string | null
    assessment?: string | null
    treatment?: string | null
    notes?: string | null
    disposition?: string | null
    referred_to?: string | null
    picked_up_by?: string | null
    parent_notified?: boolean | number | null
    notified_method?: string | null
    notified_at?: string | null
    allergies?: string[]
    medicines?: { name: string; quantity?: number | null; dose?: string | null; given_at?: string | null }[]
    patient?: LogPatient | null
}

// Black only: text, labels and lines differ by weight and shade of grey, not colour.
const INK: [number, number, number] = [0, 0, 0]
const MUTED: [number, number, number] = [90, 90, 90]
const RULE: [number, number, number] = [150, 150, 150]
const BRAND = INK

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim())

/** The PDF preview's report: a form, drawn by drawClinicLog instead of tables. */
export function clinicLogReport(log: ClinicLog): PdfReport {
    const who = patientName(log.patient).replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "student"
    const day = text(log.visit_datetime).slice(0, 10) || new Date().toISOString().slice(0, 10)
    return {
        title: "Clinic log form",
        tables: [],
        filename: `clinic-log-${who}-${day}${log.visit_id ? `-${log.visit_id}` : ""}.pdf`,
        render: () => drawClinicLog(log),
    }
}

export async function drawClinicLog(log: ClinicLog): Promise<jsPDF> {
    const { jsPDF } = await import("jspdf")
    const doc = new jsPDF({ unit: "pt", format: "a4" })
    const W = doc.internal.pageSize.getWidth()
    const H = doc.internal.pageSize.getHeight()
    const M = 36
    const inner = W - M * 2
    doc.setProperties({ title: "Clinic log form", creator: "Healix" })
    doc.setLineWidth(0.6)

    // Header: plain text over a single rule.
    doc.setTextColor(...INK)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.text("SCHOOL CLINIC", M, M + 12)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(15)
    doc.text("CLINIC LOG FORM", M, M + 30)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.text("Form no.", W - M - 70, M + 30, { align: "right" })
    doc.setFont("courier", "bold")
    doc.setFontSize(12)
    doc.text(log.visit_id ? String(log.visit_id).padStart(6, "0") : "______", W - M, M + 30, { align: "right" })
    doc.setDrawColor(...INK)
    doc.setLineWidth(1)
    doc.line(M, M + 38, W - M, M + 38)
    doc.setLineWidth(0.5)

    let y = M + 46

    // A row of labelled boxes; widths are fractions of the page width.
    function boxes(cells: [string, string, number][], height = 30) {
        let x = M
        doc.setDrawColor(...RULE)
        for (const [label, value, share] of cells) {
            const w = inner * share
            doc.rect(x, y, w, height)
            doc.setFont("helvetica", "bold")
            doc.setFontSize(6.5)
            doc.setTextColor(...MUTED)
            doc.text(label.toUpperCase(), x + 5, y + 9)
            doc.setFont("helvetica", "normal")
            doc.setFontSize(10)
            doc.setTextColor(...INK)
            const fitted = doc.splitTextToSize(value, w - 10)[0] || ""
            doc.text(fitted, x + 5, y + height - 8)
            x += w
        }
        y += height
    }

    const when = visitDateParts(log.visit_datetime)
    const p = log.patient
    boxes([["Name of student", patientName(p), 0.55], ["ID number", text(p?.student_id), 0.25], ["Date", when.date, 0.2]])
    boxes([
        ["Grade / year & section", gradeOf(p), 0.42], ["Age", ageOn(p?.birthday), 0.1],
        ["Sex", text(p?.sex), 0.12], ["Time in", visitDateParts(log.time_in || log.visit_datetime).time, 0.18],
        ["Time out", visitDateParts(log.time_out).time, 0.18],
    ])

    if (log.allergies?.length) {
        y += 6
        doc.setDrawColor(...INK)
        doc.setLineWidth(1)
        doc.rect(M, y, inner, 18)
        doc.setLineWidth(0.6)
        doc.setFont("helvetica", "bold")
        doc.setFontSize(9)
        doc.setTextColor(...INK)
        doc.text(`ALLERGIES: ${log.allergies.join(", ")}`, M + 6, y + 12)
        y += 18
    }

    const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"]
    function heading(n: number, title: string) {
        y += 10
        doc.setDrawColor(...INK)
        doc.line(M, y + 16, M + inner, y + 16)
        doc.setFont("courier", "bold")
        doc.setFontSize(9)
        doc.setTextColor(...BRAND)
        doc.text(`${NUMERALS[n - 1]}.`, M, y + 11)
        doc.setFont("helvetica", "bold")
        doc.setFontSize(8)
        doc.setTextColor(...INK)
        doc.text(title.toUpperCase(), M + 30, y + 11)
        y += 16
    }

    // Ruled lines with the text written on them; extra lines stay blank for handwriting.
    function lines(value: string, count: number) {
        const written: string[] = value ? doc.splitTextToSize(value, inner - 12) : []
        const total = Math.max(count, written.length)
        doc.setFont("helvetica", "normal")
        doc.setFontSize(10)
        doc.setTextColor(...INK)
        doc.setDrawColor(...RULE)
        for (let i = 0; i < total; i++) {
            const line = y + 18 * (i + 1)
            if (written[i]) doc.text(written[i], M + 6, line - 4)
            doc.line(M, line, M + inner, line)
        }
        y += 18 * total + 2
    }

    function blank(label: string, value: string, x: number, width: number, atY = y) {
        doc.setFont("helvetica", "bold")
        doc.setFontSize(7)
        doc.setTextColor(...MUTED)
        doc.text(label.toUpperCase(), x, atY)
        const start = x + doc.getTextWidth(label.toUpperCase()) + 6
        doc.setFont("helvetica", "normal")
        doc.setFontSize(10)
        doc.setTextColor(...INK)
        if (value) doc.text(doc.splitTextToSize(value, x + width - start - 2)[0] || "", start + 2, atY - 1)
        doc.setDrawColor(...RULE)
        doc.line(start, atY + 2, x + width, atY + 2)
    }

    function tick(label: string, checked: boolean, x: number, atY: number) {
        doc.setDrawColor(...INK)
        doc.setLineWidth(0.7)
        doc.rect(x, atY - 8, 9, 9)
        if (checked) {
            doc.setLineWidth(1.4)
            doc.line(x + 1.8, atY - 3.5, x + 3.8, atY - 1)
            doc.line(x + 3.8, atY - 1, x + 7.5, atY - 6.5)
        }
        doc.setLineWidth(0.5)
        doc.setFont("helvetica", checked ? "bold" : "normal")
        doc.setFontSize(9.5)
        doc.setTextColor(...INK)
        doc.text(label, x + 14, atY)
    }

    heading(1, "Visit")
    y += 16
    blank("Type of visit", text(log.service_name), M + 6, inner / 2 - 16)
    blank("Attended by", text(log.staff_name), M + inner / 2 + 6, inner / 2 - 12)
    y += 6

    heading(2, "Vital signs")
    boxes([
        ["Temperature (°C)", text(log.temperature), 0.2], ["Blood pressure (mmHg)", text(log.blood_pressure), 0.22],
        ["Pulse rate (bpm)", text(log.pulse_rate), 0.2], ["Resp. rate (/min)", text(log.respiratory_rate), 0.19],
        ["Weight (kg)", text(log.weight), 0.19],
    ], 28)

    heading(3, "Chief complaint")
    lines(text(log.complaint), 2)
    heading(4, "Assessment / findings")
    lines(text(log.assessment), 3)
    heading(5, "Intervention / treatment")
    lines(text(log.treatment), 3)

    // Medicines given, as a small table with room to write more.
    const medicines = log.medicines ?? []
    const rows = Math.max(3, medicines.length)
    y += 6
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    doc.text("MEDICINES GIVEN", M, y + 8)
    y += 12
    doc.setDrawColor(...RULE)
    doc.rect(M, y, inner, 14)
    doc.setTextColor(...INK)
    doc.text("MEDICINE", M + 6, y + 10)
    const doseX = M + inner * 0.46
    const timeX = M + inner * 0.76
    const qtyX = M + inner * 0.9
    doc.text("DOSE", doseX + 6, y + 10)
    doc.text("TIME", timeX + 6, y + 10)
    doc.text("QTY", qtyX + 6, y + 10)
    for (const x of [doseX, timeX, qtyX]) doc.line(x, y, x, y + 14 + rows * 16)
    // One line per medicine: anything too long for its column is cut with dots.
    const fit = (value: string, width: number) => {
        if (doc.getTextWidth(value) <= width) return value
        while (value && doc.getTextWidth(`${value}...`) > width) value = value.slice(0, -1)
        return `${value}...`
    }
    y += 14
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9.5)
    for (let i = 0; i < rows; i++) {
        doc.rect(M, y, inner, 16)
        const med = medicines[i]
        if (med) {
            doc.text(fit(med.name, doseX - M - 10), M + 6, y + 11.5)
            if (med.dose) doc.text(fit(med.dose, timeX - doseX - 10), doseX + 6, y + 11.5)
            const { time } = visitDateParts(med.given_at)
            if (time) doc.text(time, timeX + 6, y + 11.5)
            if (med.quantity) doc.text(String(med.quantity), qtyX + 6, y + 11.5)
        }
        y += 16
    }

    heading(6, "Remarks")
    lines(text(log.notes), 2)

    heading(7, "Disposition")
    y += 16
    const options = Object.entries(DISPOSITIONS)
    const column = inner / 3
    options.forEach(([key, label], i) => tick(label, log.disposition === key, M + 6 + (i % 3) * column, y + Math.floor(i / 3) * 16))
    y += Math.ceil(options.length / 3) * 16 + 6
    const leaving = log.disposition === "emergency" ? "Taken to" : "Referred to"
    blank(leaving, text(log.referred_to), M + 6, inner / 2 - 16)
    blank("Picked up by", text(log.picked_up_by), M + inner / 2 + 6, inner / 2 - 12)
    y += 18
    const notified = Boolean(Number(log.parent_notified ?? 0))
    tick("Parent / guardian notified", notified, M + 6, y)
    blank("How / when", notified
        ? `${NOTIFY_METHODS[text(log.notified_method)] || text(log.notified_method)}${log.notified_at ? `, ${visitDateParts(log.notified_at).time}` : ""}`
        : "", M + inner / 2 + 6, inner / 2 - 12)

    // Signatures, kept at the foot of the page.
    const signY = Math.max(y + 46, H - M - 58)
    doc.setDrawColor(...INK)
    doc.line(M + 6, signY, M + inner / 2 - 20, signY)
    doc.line(M + inner / 2 + 20, signY, M + inner - 6, signY)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(10)
    doc.setTextColor(...INK)
    if (log.staff_name) doc.text(text(log.staff_name), M + inner / 4, signY - 5, { align: "center" })
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    doc.text("SIGNATURE OVER PRINTED NAME OF ATTENDING NURSE / PHYSICIAN", M + inner / 4, signY + 10, { align: "center" })
    doc.text("SIGNATURE OF STUDENT", M + (inner * 3) / 4, signY + 10, { align: "center" })

    doc.setFont("helvetica", "normal")
    doc.setFontSize(7)
    doc.text("Confidential: student health information. Keep in the clinic file.", M, H - M + 6)
    doc.text(`Healix · printed ${new Date().toLocaleString()}`, W - M, H - M + 6, { align: "right" })
    return doc
}
