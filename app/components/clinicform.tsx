import React from "react"
import { describeLevel } from "../school"

/*
 * The visit dialogs laid out like a school clinic log form: a form header with the
 * clinic's name and the form number, the student's details in ruled boxes, then numbered
 * sections. The printed form (clinicLogPdf.ts) follows the same order, so the screen
 * and the paper copy read alike.
 */

export interface LogPatient {
    first_name?: string | null
    middle_name?: string | null
    last_name?: string | null
    student_id?: string | null
    department?: string | null
    level?: number | string | null
    strand?: string | null
    birthday?: string | null
    sex?: string | null
}

// Fields on the form: ruled lines rather than boxes, as on paper.
export const lineInput =
    "block w-full border-0 border-b border-sage-300 bg-transparent px-1 py-1 text-sm text-sage-900 outline-none transition " +
    "placeholder:text-sage-300 focus:border-brand-600 focus:bg-brand-50/40"
export const lineTextarea =
    "block w-full resize-y rounded-sm border border-sage-200 bg-[repeating-linear-gradient(transparent,transparent_27px,#e3e9e5_28px)] " +
    "px-2 py-1 text-sm leading-7 text-sage-900 outline-none focus:border-brand-500"

export function patientName(p?: LogPatient | null) {
    if (!p) return ""
    return [p.last_name ? `${p.last_name},` : "", p.first_name, p.middle_name].filter(Boolean).join(" ").trim()
}

export function ageOn(birthday?: string | null, on = new Date()) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthday || "")
    if (!match) return ""
    const [year, month, day] = match.slice(1).map(Number)
    let age = on.getFullYear() - year
    if (on.getMonth() + 1 < month || (on.getMonth() + 1 === month && on.getDate() < day)) age -= 1
    return age >= 0 ? String(age) : ""
}

export function gradeOf(p?: LogPatient | null) {
    if (!p) return ""
    return describeLevel(p.department, p.level, p.strand) || p.department || ""
}

/**
 * The whole form on one sheet: a single border around everything, with the parts
 * divided by thin rules, as on the paper form.
 */
export function LogSheet({ children }: { children: React.ReactNode }) {
    return <div className="divide-y divide-sage-200 rounded-sm border border-sage-300 bg-white">{children}</div>
}

/** A filled-in blank: small label, the answer on a ruled line. */
function HeaderBlank({ label, value, mono = false, className = "" }: { label: string; value: string; mono?: boolean; className?: string }) {
    return (
        <div className={`min-w-0 ${className}`}>
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-sage-500">{label}</dt>
            <dd className={`m-0 truncate border-b border-sage-300 py-0.5 text-[13px] text-sage-900 ${mono ? "font-mono" : ""}`}>{value || "—"}</dd>
        </div>
    )
}

/** The top of the form: its title and number, then the student's details on ruled lines. */
export function LogSheetHeader({ formNo, date, time, patient }: {
    formNo?: number | string | null
    date: string
    time?: string
    patient?: LogPatient | null
}) {
    return (
        <div className="px-4 pb-3 pt-3">
            <div className="flex items-end justify-between gap-3 border-b-2 border-sage-800 pb-1.5">
                <div>
                    <p className="m-0 text-[10px] font-medium uppercase tracking-[0.2em] text-sage-500">School Clinic</p>
                    <p className="m-0 text-base font-semibold tracking-wide text-sage-900">CLINIC LOG FORM</p>
                </div>
                <p className="m-0 text-xs text-sage-500">
                    Form no. <span className="font-mono text-sm font-semibold text-sage-900">{formNo ? String(formNo).padStart(6, "0") : "New"}</span>
                </p>
            </div>
            <dl className="m-0 mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-6">
                <HeaderBlank label="Name of student" value={patientName(patient)} className="col-span-2 sm:col-span-3" />
                <HeaderBlank label="ID number" value={patient?.student_id || ""} mono className="sm:col-span-2" />
                <HeaderBlank label="Date" value={date} />
                <HeaderBlank label="Grade / year & section" value={gradeOf(patient)} className="col-span-2 sm:col-span-3" />
                <HeaderBlank label="Age" value={ageOn(patient?.birthday)} />
                <HeaderBlank label="Sex" value={patient?.sex ? patient.sex[0].toUpperCase() + patient.sex.slice(1) : ""} />
                <HeaderBlank label="Time in" value={time || ""} mono />
            </dl>
        </div>
    )
}

/** Allergies, inside the sheet, where nobody can miss them. */
export function LogAllergies({ allergies }: { allergies: string[] }) {
    if (!allergies.length) return null
    return (
        <p role="alert" className="m-0 bg-red-50 px-4 py-2 text-[13px] text-red-800">
            <i className="bi bi-exclamation-octagon-fill mr-1.5" aria-hidden="true" />
            <span className="font-semibold uppercase tracking-wide">Allergies:</span> {allergies.join(", ")}
        </p>
    )
}

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"]

/** A numbered part of the form: a small heading, then its blanks. */
export function LogSection({ number, title, note, children, className = "" }: {
    number: number
    title: string
    note?: React.ReactNode
    children: React.ReactNode
    className?: string
}) {
    return (
        <fieldset className={`m-0 min-w-0 border-0 px-4 py-3 ${className}`}>
            <legend className="sr-only">{title}</legend>
            <div aria-hidden="true" className="mb-1.5 flex items-baseline gap-2">
                <span className="w-6 font-mono text-xs font-semibold text-sage-600">{NUMERALS[number - 1]}.</span>
                <span className="text-xs font-semibold uppercase tracking-wider text-sage-800">{title}</span>
                {note && <span className="ml-auto text-[11px] text-sage-400">{note}</span>}
            </div>
            <div className="pl-8">{children}</div>
        </fieldset>
    )
}

/** A labelled blank on the form. The label sits under the line's top, as on paper. */
export function LogField({ label, htmlFor, unit, required, className = "", children }: {
    label: string
    htmlFor: string
    unit?: string
    required?: boolean
    className?: string
    children: React.ReactNode
}) {
    return (
        <div className={className}>
            <label htmlFor={htmlFor} className="block text-[10px] font-semibold uppercase tracking-wider text-sage-500">
                {label}{required && <span className="text-red-600" aria-hidden="true"> *</span>}
            </label>
            <div className="flex items-end gap-1">
                <div className="min-w-0 flex-1">{children}</div>
                {unit && <span className="pb-1.5 text-xs text-sage-500">{unit}</span>}
            </div>
        </div>
    )
}

/** Tick-box choices, one of which is picked, like the boxes on a paper form. */
export function LogChoices({ name, value, options, onChange }: {
    name: string
    value: string
    options: [string, string][]
    onChange: (value: string) => void
}) {
    return (
        <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {options.map(([key, text]) => {
                const checked = value === key
                return (
                    <label key={key || "none"} className="flex cursor-pointer items-center gap-2.5 rounded-sm px-1 py-1 text-sm text-sage-800 hover:bg-sage-50 focus-within:ring-2 focus-within:ring-brand-100">
                        <input type="radio" name={name} value={key} checked={checked} onChange={() => onChange(key)} className="sr-only" />
                        <span aria-hidden="true"
                            className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-[1px] border-2 ${checked ? "border-brand-800 bg-brand-800 text-white" : "border-sage-400 bg-white"}`}>
                            {checked && <i className="bi bi-check text-[13px] leading-none" />}
                        </span>
                        <span className={checked ? "font-semibold text-brand-900" : ""}>{text}</span>
                    </label>
                )
            })}
        </div>
    )
}
