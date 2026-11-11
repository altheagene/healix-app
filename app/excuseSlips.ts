/*
 * Clinic excuse slips: what a student is excused from, as a small paper for the
 * instructor. Each slip is a quarter of an A4 sheet (A6 size) with dashed cut lines, up
 * to four to a sheet, black on white. It never says why the student came: that stays in
 * the visit record. Must match backend/models/excuse_model.py.
 */
import type { jsPDF } from "jspdf"
import type { PdfReport } from "./pdf"
import { patientName } from "./components/clinicform"
import { describeLevel } from "./school"
import { visitDateParts } from "./visitOutcomes"

export const EXCUSED_FROM: Record<string, string> = {
    subject: "Class / subject",
    period: "Classes from … to …",
    pe: "PE / physical activity",
    rest_of_day: "The rest of the day",
}

export const ADVICE: Record<string, string> = {
    return_to_class: "May return to class",
    rested_returned: "Rested, then returned to class",
    sent_home: "Sent home with parent / guardian",
    referred: "Referred for further care",
}

/** The advice that matches how a visit ended, as the slip's starting choice. */
export const ADVICE_FOR_DISPOSITION: Record<string, string> = {
    returned_to_class: "return_to_class",
    rested_returned: "rested_returned",
    sent_home: "sent_home",
    referred: "referred",
    emergency: "referred",
}

export interface ExcuseSlip {
    slip_id: number
    visit_id: number
    excused_from: string[]
    subject?: string | null
    instructor?: string | null
    from_time?: string | null
    to_time?: string | null
    pe_until?: string | null
    advice?: string | null
    issued_by_name?: string | null
    issued_by_role?: string | null
    issued_at: string
    time_in?: string | null
    time_out?: string | null
    first_name?: string | null
    middle_name?: string | null
    last_name?: string | null
    student_id?: string | null
    department?: string | null
    level?: number | string | null
    strand?: string | null
}

export const slipNumber = (slip: Pick<ExcuseSlip, "slip_id">) => String(slip.slip_id).padStart(6, "0")

/** For the PDF preview: one or more slips, four to a sheet. */
export function excuseSlipReport(slips: ExcuseSlip[]): PdfReport {
    const first = slips[0]
    const name = slips.length === 1
        ? `excuse-slip-${slipNumber(first)}.pdf`
        : `excuse-slips-${first.issued_at.slice(0, 10)}.pdf`
    return { title: slips.length === 1 ? "Excuse slip" : `${slips.length} excuse slips`, tables: [], filename: name, render: () => drawExcuseSlips(slips) }
}

const INK: [number, number, number] = [0, 0, 0]
const MUTED: [number, number, number] = [90, 90, 90]
const RULE: [number, number, number] = [150, 150, 150]
const text = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim())

export async function drawExcuseSlips(slips: ExcuseSlip[]): Promise<jsPDF> {
    const { jsPDF } = await import("jspdf")
    const doc = new jsPDF({ unit: "pt", format: "a4" })
    const W = doc.internal.pageSize.getWidth()
    const H = doc.internal.pageSize.getHeight()
    const cellW = W / 2
    const cellH = H / 2
    doc.setProperties({ title: "Excuse slips", creator: "Healix" })

    slips.forEach((slip, index) => {
        if (index > 0 && index % 4 === 0) doc.addPage()
        const position = index % 4
        const x = (position % 2) * cellW
        const y = Math.floor(position / 2) * cellH
        // Cut lines along the inner edges of this quarter.
        doc.setDrawColor(...RULE)
        doc.setLineWidth(0.5)
        doc.setLineDashPattern([4, 3], 0)
        if (position % 2 === 0) doc.line(x + cellW, y, x + cellW, y + cellH)
        if (position < 2) doc.line(x, y + cellH, x + cellW, y + cellH)
        doc.setLineDashPattern([], 0)
        if (position === 0) {
            doc.setFontSize(6)
            doc.setTextColor(...MUTED)
            doc.text("- - cut along the dashed lines - -", cellW - 6, cellH - 4, { align: "right" })
        }
        drawSlip(doc, slip, x + 22, y + 24, cellW - 44)
    })
    return doc
}

function drawSlip(doc: jsPDF, slip: ExcuseSlip, x: number, top: number, width: number) {
    let y = top
    const right = x + width

    // Heading
    doc.setTextColor(...INK)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(6.5)
    doc.text("SCHOOL CLINIC", x, y)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(11)
    doc.text("CLINIC EXCUSE SLIP", x, y + 13)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7)
    doc.text("No.", right - 44, y + 13, { align: "right" })
    doc.setFont("courier", "bold")
    doc.setFontSize(10)
    doc.text(slipNumber(slip), right, y + 13, { align: "right" })
    doc.setDrawColor(...INK)
    doc.setLineWidth(0.8)
    doc.line(x, y + 18, right, y + 18)
    doc.setLineWidth(0.5)
    y += 34

    function blank(label: string, value: string, bx: number, bw: number, by = y) {
        doc.setFont("helvetica", "bold")
        doc.setFontSize(6.2)
        doc.setTextColor(...MUTED)
        doc.text(label.toUpperCase(), bx, by)
        const start = bx + doc.getTextWidth(label.toUpperCase()) + 4
        doc.setFont("helvetica", "normal")
        doc.setFontSize(8.5)
        doc.setTextColor(...INK)
        if (value) doc.text(doc.splitTextToSize(value, bx + bw - start - 2)[0] || "", start + 1, by - 1)
        doc.setDrawColor(...RULE)
        doc.line(start, by + 1.5, bx + bw, by + 1.5)
    }

    function tick(label: string, checked: boolean, tx: number, ty: number) {
        doc.setDrawColor(...INK)
        doc.setLineWidth(0.6)
        doc.rect(tx, ty - 7, 7.5, 7.5)
        if (checked) {
            doc.setLineWidth(1.1)
            doc.line(tx + 1.4, ty - 3.2, tx + 3.1, ty - 1.1)
            doc.line(tx + 3.1, ty - 1.1, tx + 6.3, ty - 5.8)
        }
        doc.setLineWidth(0.5)
        doc.setFont("helvetica", checked ? "bold" : "normal")
        doc.setFontSize(8)
        doc.setTextColor(...INK)
        doc.text(label, tx + 12, ty)
    }

    const half = width / 2
    const when = visitDateParts(slip.issued_at)
    blank("Date", when.date, x, half - 6)
    blank("Time issued", when.time, x + half + 6, half - 6)
    y += 19
    blank("Name", patientName(slip), x, width)
    y += 19
    blank("ID no.", text(slip.student_id), x, half - 6)
    blank("Grade / section", describeLevel(slip.department, slip.level, slip.strand, true) || text(slip.department), x + half + 6, half - 6)
    y += 19
    blank("At the clinic from", visitDateParts(slip.time_in).time, x, half + 18)
    blank("to", visitDateParts(slip.time_out).time || "", x + half + 26, half - 26)
    y += 20

    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.setTextColor(...INK)
    doc.text(doc.splitTextToSize("The student above was seen at the school clinic and is excused from:", width), x, y)
    y += 17

    const excused = new Set(slip.excused_from)
    tick("Class / subject", excused.has("subject"), x, y)
    blank("", text(slip.subject), x + 72, width - 72, y)
    y += 13
    blank("Instructor", text(slip.instructor), x + 12, width - 12, y)
    y += 17
    tick("Classes from", excused.has("period"), x, y)
    blank("", text(slip.from_time), x + 66, 52, y)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.text("to", x + 124, y)
    blank("", text(slip.to_time), x + 134, 52, y)
    y += 17
    tick("PE / physical activity until", excused.has("pe"), x, y)
    blank("", text(slip.pe_until), x + 118, width - 118, y)
    y += 17
    tick("The rest of the day", excused.has("rest_of_day"), x, y)
    y += 18

    doc.setFont("helvetica", "bold")
    doc.setFontSize(6.2)
    doc.setTextColor(...MUTED)
    doc.text("ADVICE", x, y)
    y += 11
    Object.entries(ADVICE).forEach(([key, label], i) => tick(label, slip.advice === key, x, y + i * 13))
    y += 4 * 13 + 18

    // Signatures
    doc.setDrawColor(...INK)
    doc.line(x, y, x + width, y)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8.5)
    doc.setTextColor(...INK)
    if (slip.issued_by_name) doc.text(text(slip.issued_by_name), x + width / 2, y - 3, { align: "center" })
    doc.setFont("helvetica", "bold")
    doc.setFontSize(6)
    doc.setTextColor(...MUTED)
    doc.text(`ISSUED BY (SIGNATURE OVER PRINTED NAME)${slip.issued_by_role ? ` · ${text(slip.issued_by_role).toUpperCase()}` : ""}`,
        x + width / 2, y + 7, { align: "center" })
    y += 34
    doc.setDrawColor(...INK)
    doc.line(x, y, x + width * 0.62, y)
    doc.line(x + width * 0.7, y, x + width, y)
    doc.text("RECEIVED BY INSTRUCTOR", x + width * 0.31, y + 7, { align: "center" })
    doc.text("TIME", x + width * 0.85, y + 7, { align: "center" })
    y += 20

    doc.setFont("helvetica", "normal")
    doc.setFontSize(5.8)
    doc.text(doc.splitTextToSize(`Health details are kept by the clinic. To verify this slip, contact the clinic and quote no. ${slipNumber(slip)}.`, width), x, y)
}
