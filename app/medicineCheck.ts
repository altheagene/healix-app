import React from "react"
import { apiFetch } from "./api"
import { localDateTime } from "./visitOutcomes"

export interface MedicineRow {
  /** null until a medicine is chosen */
  supply_id: number | null
  quantity: number
  auto_deduct?: boolean | number
  dose?: string | null
  /** Clinic time as stored, "2026-01-31 09:05:00" */
  given_at?: string | null
  override_reason?: string | null
  /** Kept from a saved visit, for a medicine that has since run out and left the list. */
  supply_name?: string
}

/** From backend/models/medicine_safety.py. `index` counts only rows with a medicine chosen. */
export interface MedicineWarning {
  index: number
  kind: "allergy" | "repeat"
  level: "warning" | "info"
  message: string
  needs_reason: boolean
}

export interface MedicineCheck {
  /** Warnings for a row, by its place in the form. */
  forRow: (row: number) => MedicineWarning[]
  failed: boolean
  /** Shows what the server said when it refused a save. */
  show: (warnings: MedicineWarning[]) => void
}

const chosen = (rows: MedicineRow[]) => rows.filter(row => row.supply_id)

/** Asks the server about the chosen medicines whenever they change. Saving checks again. */
export function useMedicineCheck(patientId: unknown, visitDatetime: string | undefined, rows: MedicineRow[], visitId?: number): MedicineCheck {
  const [result, setResult] = React.useState<{ medicines: string; warnings: MedicineWarning[] }>({ medicines: "", warnings: [] })
  const [failed, setFailed] = React.useState(false)
  // Which medicines, in order. Old warnings stay up while a time or dose is edited, but
  // never next to a different medicine.
  const medicines = chosen(rows).map(row => row.supply_id).join(",")
  const body = JSON.stringify({
    patient_id: patientId, visit_datetime: visitDatetime, visit_id: visitId,
    medications: chosen(rows).map(({ supply_id, quantity, given_at, dose }) =>
      // The dose only matters for telling whether a saved medicine was changed.
      ({ supply_id, quantity, given_at, ...(visitId ? { dose } : {}) })),
  })

  React.useEffect(() => {
    if (!medicines || !patientId || !visitDatetime) return
    let current = true
    const timer = setTimeout(async () => {
      const response = await apiFetch("/checkmedicines", {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
      }).catch(() => null)
      const data = await response?.json().catch(() => null)
      if (!current) return
      const ok = Boolean(response?.ok && Array.isArray(data?.warnings))
      setFailed(!ok)
      if (ok) setResult({ medicines, warnings: data.warnings })
    }, 350)
    return () => { current = false; clearTimeout(timer) }
  }, [body, medicines, patientId, visitDatetime])

  return {
    failed: failed && medicines !== "",
    show: (warnings) => setResult({ medicines, warnings }),
    forRow: (row) => {
      if (!rows[row]?.supply_id || result.medicines !== medicines) return []
      const index = chosen(rows.slice(0, row)).length
      return result.warnings.filter(warning => warning.index === index)
    },
  }
}

/**
 * What still has to be filled in before these medicines can be saved, or null. Also moves to
 * the field that needs it: the form's error shows at the top, out of sight from down here.
 */
export function medicineProblem(rows: MedicineRow[], check: MedicineCheck): string | null {
  const stopAt = (field: string, message: string) => {
    document.getElementById(field)?.focus()
    return message
  }
  const now = localDateTime(new Date(Date.now() + 5 * 60_000))
  for (const [index, row] of rows.entries()) {
    if (!row.supply_id) return stopAt(`med-${index}`, "Choose a medicine, or remove the empty row.")
    if (!row.given_at) return stopAt(`med-time-${index}`, "Enter when each medicine was given.")
    if (row.given_at.replace("T", " ") > now) return stopAt(`med-time-${index}`, "A medicine's time is in the future. Check when it was given.")
    if (check.forRow(index).some(w => w.needs_reason) && !row.override_reason?.trim()) {
      return stopAt(`med-reason-${index}`, "Check the medicine warnings. To give a medicine anyway, write the reason.")
    }
  }
  return null
}
