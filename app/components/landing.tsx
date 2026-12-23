import React from "react"
import { Link } from "react-router"
import ClinicScene from "~/components/clinicscene";
import Logo from "~/components/logo";

/*
 * What a visitor sees before signing in: what Healix is, what it does, and a way in.
 * Built from the app's own palette (app.css). The picture is Healix's own: a school clinic
 * room (clinicscene.tsx), with a label on each thing Healix keeps track of.
 */

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-semibold no-underline transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
const darkButton = `${button} bg-brand-800 text-white hover:bg-brand-900`
const lightButton = `${button} bg-white text-brand-900 shadow-card hover:bg-sage-50`

// Side padding that also keeps every section to the same 1240px on wide screens.
const gutter = "px-4 sm:px-[max(2.5rem,calc(50%-620px))]"

const ROLES = [
    { title: "Nurses", icon: "bi-heart-pulse", text: "Record visits, give medicine, close visits and call parents." },
    { title: "Doctors", icon: "bi-clipboard2-pulse", text: "Assess, treat and refer, with the full history in front of them." },
    { title: "Staff and working scholars", icon: "bi-person-badge", text: "Check students in and keep appointments moving." },
    { title: "Admins", icon: "bi-shield-lock", text: "Manage accounts and roles, and see the audit log." },
]

/** What Healix knows about the room: a label over each part of the picture. `place` is where on wide screens. */
const LABELS = [
    { icon: "bi-people-fill", title: "2 in the clinic now", text: "1 waiting outside", place: "lg:left-[3.5%] lg:top-[4%]" },
    { icon: "bi-capsule", title: "Paracetamol is low", text: "12 left, time to reorder", place: "lg:left-[37%] lg:top-[4%]" },
    { icon: "bi-thermometer-half", title: "Rafael, 38.4 °C", text: "Resting for 28 minutes", place: "lg:left-[67%] lg:top-[36%]" },
    { icon: "bi-telephone-fill", title: "Mother called, 10:42", text: "On her way to pick him up", place: "lg:left-[41%] lg:top-[51%]" },
]

const FEATURES = [
    { icon: "bi-person-vcard", title: "Student records", text: "Every student's allergies, conditions, emergency contact and visit history on one page, with an allergy warning wherever medicine is given." },
    { icon: "bi-upc-scan", title: "Scan-to-check-in", text: "Type or scan a student ID to open their record ready for a visit, or register them straight from the school roster." },
    { icon: "bi-hospital", title: "Clinic board", text: "See who is in the clinic right now and for how long, and close each visit with how it ended." },
    { icon: "bi-telephone", title: "Parent notification", text: "Sent home or referred? Healix asks who picked the student up and keeps a record of how the parent was told." },
    { icon: "bi-capsule", title: "Medicine inventory", text: "Batches with expiry dates, the oldest given first, reorder levels per item, and every tablet accounted for with a reason." },
    { icon: "bi-calendar-check", title: "Appointments", text: "Book clearances, dental check-ups and follow-ups in open time slots, and mark them done in one tap." },
    { icon: "bi-bar-chart-line", title: "Reports", text: "Visits, top complaints, busiest hours and repeat visitors for any period, ready to print or download for the school office." },
    { icon: "bi-people", title: "Staff and roles", text: "Nurses, doctors, front-desk staff and admins each see what their role needs. Switch an account off when someone leaves." },
]

const STEPS = [
    { title: "Check in", text: "Scan the student's ID. Their record opens with allergies and conditions in view." },
    { title: "Record the visit", text: "Complaint, vitals, assessment, treatment and any medicine, taken off stock as you save." },
    { title: "Close it", text: "Back to class, sent home, referred or an emergency, with who picked them up." },
    { title: "Tell the parent", text: "Call from the visit and note it, so nobody wonders whether home was told." },
]

/** Delay for one item in a staggered animation, read by the CSS as --d. */
function delay(seconds: number) {
    return { "--d": `${seconds}s` } as React.CSSProperties
}

/** Fades in each [data-reveal] element the first time it scrolls into view. */
function useScrollReveal(root: React.RefObject<HTMLDivElement | null>) {
    React.useEffect(() => {
        const container = root.current
        if (!container || typeof IntersectionObserver === "undefined") return
        container.classList.add("reveal-ready")
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue
                entry.target.classList.add("is-visible")
                observer.unobserve(entry.target)
            }
        }, { root: container, threshold: 0.15, rootMargin: "0px 0px -40px 0px" })
        container.querySelectorAll("[data-reveal]").forEach(el => observer.observe(el))
        return () => observer.disconnect()
    }, [root])
}

export default function Landing({ onSignIn }: { onSignIn: () => void }) {
    const scroller = React.useRef<HTMLDivElement>(null)
    useScrollReveal(scroller)
    // The bar gets a soft edge once the page has scrolled under it.
    const [scrolled, setScrolled] = React.useState(false)
    const [activeSection, setActiveSection] = React.useState("")

    function onScroll(event: React.UIEvent<HTMLDivElement>) {
        const container = event.currentTarget
        setScrolled(container.scrollTop > 8)
        setActiveSection(sectionInView(container))
    }

    return (
        // The app pins <body> to the screen for its own layout, so this page scrolls itself.
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto scroll-smooth bg-white font-sans text-sage-900">
            <style>{"@media (prefers-reduced-motion: reduce) { .scroll-smooth { scroll-behavior: auto; } }"}</style>
            <div className="overflow-x-clip bg-white">
                <Header onSignIn={onSignIn} scrolled={scrolled} active={activeSection} />
                <main>
                    <Hero onSignIn={onSignIn} />
                    <WhyHealix />
                    <Features />
                    <Roles />
                    <HowItWorks />
                    <Privacy />
                    <Closing onSignIn={onSignIn} />
                </main>
                <footer className={`${gutter} flex flex-col gap-2 border-t border-sage-100 py-6 text-xs text-sage-500 sm:flex-row sm:items-center sm:justify-between`}>
                    <Logo />
                    <p className="m-0">A clinic management system for schools. For the clinic's staff only; students and parents don't sign in.</p>
                </footer>
            </div>
        </div>
    )
}


const NAV_LINKS = [["features", "Features"], ["how-it-works", "How it works"], ["privacy", "Privacy"]]

/**
 * The section whose top has passed just under the sticky bar, or "" while the hero is in view.
 * At the very bottom the last section counts, even if it is too short to reach the bar.
 */
function sectionInView(container: HTMLElement) {
    const line = container.getBoundingClientRect().top + 120
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 4
    let current = ""
    for (const [id] of NAV_LINKS) {
        const section = container.querySelector<HTMLElement>(`#${id}`)
        if (section && (section.getBoundingClientRect().top <= line || atBottom)) current = id
    }
    return current
}

function Header({ onSignIn, scrolled, active }: { onSignIn: () => void; scrolled: boolean; active: string }) {
    return (
        <header className={`rise sticky top-0 z-30 flex items-center justify-between gap-4 ${gutter} py-4 backdrop-blur-md transition-[background-color,box-shadow] duration-300 ${scrolled ? "bg-white/85 shadow-[0_1px_0_var(--color-sage-100),0_8px_24px_-12px_rgb(11_61_58_/_0.18)]" : "bg-white/0 pt-6"}`}>
            <Logo />
            <nav aria-label="On this page" className="hidden items-center gap-1 text-[15px] md:flex">
                {NAV_LINKS.map(([id, text]) => {
                    const current = id === active
                    return (
                        <a key={id} href={`#${id}`} aria-current={current ? "location" : undefined}
                            className={`rounded-lg px-3 py-2 no-underline transition-colors hover:text-sage-900 ${current ? "bg-citron-200 font-medium text-sage-900" : "text-sage-600"}`}>
                            {text}
                        </a>
                    )
                })}
            </nav>
            <button type="button" onClick={onSignIn} className={darkButton}>Sign in</button>
        </header>
    )
}

function Hero({ onSignIn }: { onSignIn: () => void }) {
    return (
        <section aria-labelledby="hero-heading" className={`${gutter} pb-16 pt-8 sm:pt-12`}>
            <div className="mx-auto max-w-3xl text-center">
                <h1 id="hero-heading" style={delay(0.08)} className="rise m-0 text-[2.5rem] font-semibold leading-[1.06] tracking-tight text-balance text-sage-900 sm:text-[3.9rem]">
                    Your school clinic, in one calm place
                </h1>
                <p style={delay(0.18)} className="rise mx-auto mb-0 mt-5 max-w-xl text-base leading-relaxed text-sage-600 sm:text-lg">
                    Healix keeps every student visit, medicine and parent call on record, so the nurse can focus on the
                    student in front of them.
                </p>
                <div style={delay(0.28)} className="rise mt-7 flex flex-wrap justify-center gap-3">
                    <Link to="/demo" className={darkButton}>Try the demo</Link>
                    <button type="button" onClick={onSignIn} className={lightButton}>Sign in to Healix</button>
                </div>
            </div>

            <div style={delay(0.4)} className="rise relative mt-10 sm:mt-12">
                <ClinicScene className="block h-auto w-full rounded-2xl sm:rounded-3xl" />
                <ul aria-label="What Healix keeps track of, with made-up examples" className="m-0 mt-3 grid list-none grid-cols-1 gap-2.5 p-0 min-[420px]:grid-cols-2 lg:mt-0 lg:block">
                    {LABELS.map(label => (
                        <li key={label.title} className={`flex items-center gap-3 rounded-xl bg-white p-3 text-left shadow-card lg:absolute ${label.place}`}>
                            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-citron-200 text-brand-900" aria-hidden="true"><i className={`bi ${label.icon}`} /></span>
                            <span className="pr-1">
                                <span className="block text-sm font-semibold leading-tight text-sage-900">{label.title}</span>
                                <span className="mt-0.5 block text-[13px] leading-tight text-sage-600">{label.text}</span>
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    )
}

const STOCK: [string, number, string][] = [
    ["Paracetamol", 14, "bg-amber-400"], ["Cetirizine", 62, "bg-leaf-500"],
    ["Antacid", 81, "bg-leaf-500"], ["Oral rehydration salts", 45, "bg-leaf-500"],
]
// Widths of a barcode's bars and gaps, in turn.
const PATTERN = [3, 2, 1, 3, 2, 1, 4, 2, 1, 1, 3, 2, 2, 3, 1, 2, 4, 1, 1, 2, 3, 2, 1, 3, 2, 1]
const BARS = [...PATTERN, ...PATTERN.slice(6), ...PATTERN, 3]

/** Four parts of a clinic day, each shown rather than described. */
function WhyHealix() {
    return (
        <section aria-labelledby="why-heading" className={`${gutter} pb-16`}>
            <div>
                <h2 id="why-heading" data-reveal className="m-0 max-w-xl text-[2rem] font-semibold leading-[1.12] tracking-tight text-balance sm:text-[2.6rem]">
                    The small things a busy clinic can't afford to miss
                </h2>
                <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-5">
                    <Tile className="bg-citron-200 md:col-span-3" index={0} title="Checked in with one scan"
                        text="Scan or type the student's ID. Their record opens, and they join the queue.">
                        <div className="rounded-xl bg-white p-4 shadow-card">
                            <div className="flex h-16 items-stretch">
                                {BARS.map((width, i) => <span key={i} style={{ flexGrow: width }} className={i % 2 ? "" : "bg-brand-900"} />)}
                            </div>
                            <p className="m-0 mt-3 flex items-center justify-between gap-3 text-sm">
                                <span className="font-semibold">Mika Santos <span className="font-normal text-sage-600">Grade 8</span></span>
                                <span className="whitespace-nowrap rounded-lg bg-leaf-100 px-2.5 py-1 font-semibold text-leaf-800">Next in line</span>
                            </p>
                        </div>
                    </Tile>
                    <Tile className="bg-sage-100 md:col-span-2" index={1} title="Warned before a wrong dose"
                        text="Allergies, related medicines and doses given too close together.">
                        <div className="rounded-xl bg-white p-4 text-sm shadow-card">
                            <p className="m-0 font-semibold">Amoxicillin 500 mg</p>
                            <p className="m-0 mt-2.5 rounded-lg bg-amber-50 p-3 leading-snug text-amber-900 ring-1 ring-amber-200">
                                <i className="bi bi-exclamation-triangle-fill mr-2" /><b className="font-semibold">Allergic to penicillin.</b> This medicine is in the same family.
                            </p>
                        </div>
                    </Tile>
                    <Tile className="bg-leaf-200 md:col-span-2" index={2} title="Stock that counts itself"
                        text="Medicine comes off stock as it is given, oldest batch first.">
                        <div className="space-y-3 rounded-xl bg-white p-4 text-sm shadow-card">
                            {STOCK.map(([name, level, colour]) => (
                                <div key={name}>
                                    <p className="m-0 flex justify-between"><span>{name}</span>{level < 20 && <b className="font-semibold text-amber-800">Low</b>}</p>
                                    <div className="mt-1.5 h-2 rounded-full bg-sage-100"><div className={`h-2 rounded-full ${colour}`} style={{ width: `${level}%` }} /></div>
                                </div>
                            ))}
                        </div>
                    </Tile>
                    <Tile className="bg-brand-800 text-white md:col-span-3" index={3} title="Home always knows" textClass="text-brand-100"
                        text="When a student is sent home or referred, the call and who picked them up go on record.">
                        <ol className="m-0 list-none rounded-xl bg-white p-4 text-sm text-sage-900 shadow-card">
                            {[["bi-telephone-fill", "Mother called", "10:42"], ["bi-person-check-fill", "Picked up by mother", "11:15"], ["bi-check-lg", "Visit closed, sent home", "11:16"]].map(([icon, what, time], i) => (
                                <li key={what} className={`flex items-center gap-3 py-2.5 ${i ? "border-t border-sage-100" : "pt-0"} ${i === 2 ? "pb-0" : ""}`}>
                                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-citron-200 text-brand-900"><i className={`bi ${icon}`} /></span>
                                    <span className="flex-1 font-medium">{what}</span>
                                    <span className="tabular-nums text-sage-600">{time}</span>
                                </li>
                            ))}
                        </ol>
                    </Tile>
                </div>
            </div>
        </section>
    )
}

function Tile({ title, text, className, textClass = "text-sage-700", index, children }: {
    title: string; text: string; className: string; textClass?: string; index: number; children: React.ReactNode
}) {
    return (
        <article data-reveal style={delay((index % 2) * 0.1)} className={`flex flex-col justify-between gap-7 rounded-3xl p-5 sm:p-7 ${className}`}>
            <div>
                <h3 className="m-0 text-xl font-semibold tracking-tight">{title}</h3>
                <p className={`m-0 mt-1.5 max-w-md text-[15px] leading-relaxed ${textClass}`}>{text}</p>
            </div>
            <div aria-hidden="true">{children}</div>
        </article>
    )
}

/** Who works in the clinic, and what each of them does here. */
function Roles() {
    return (
        <section aria-labelledby="roles-heading" className={`${gutter} pb-16`}>
            <div data-reveal>
                <h2 id="roles-heading" className="m-0 text-[1.75rem] font-semibold leading-tight tracking-tight">Made for everyone in the clinic</h2>
                <ul className="m-0 mt-6 grid list-none grid-cols-1 gap-x-8 gap-y-6 p-0 sm:grid-cols-2 lg:grid-cols-4">
                    {ROLES.map(role => (
                        <li key={role.title} className="border-t-2 border-citron-300 pt-4">
                            <h3 className="m-0 text-base font-semibold"><i className={`bi ${role.icon} mr-2 text-brand-600`} aria-hidden="true" />{role.title}</h3>
                            <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-sage-600">{role.text}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    )
}

function Features() {
    return (
        <section id="features" aria-labelledby="features-heading" className={`${gutter} scroll-mt-20 py-16`}>
            <div data-reveal className="mb-10 max-w-2xl">
                <p className="m-0 text-xs font-semibold uppercase tracking-wider text-brand-700">Features</p>
                <h2 id="features-heading" className="m-0 mt-2 text-[2rem] font-medium leading-tight tracking-tight">Everything the clinic does in a day</h2>
                <p className="m-0 mt-3 text-sm leading-relaxed text-sage-600">From the first headache of the morning to the report the principal asks for at the end of the month.</p>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
                {FEATURES.map((f, i) => (
                    <li key={f.title} data-reveal style={delay((i % 4) * 0.08)} className="group rounded-[22px] border border-sage-100 bg-white p-5 shadow-card transition hover:-translate-y-0.5">
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-citron-200 text-lg text-brand-900 transition duration-300 group-hover:scale-110 group-hover:bg-citron-300" aria-hidden="true">
                            <i className={`bi ${f.icon}`} />
                        </span>
                        <h3 className="m-0 mt-4 text-base font-semibold">{f.title}</h3>
                        <p className="m-0 mt-2 text-sm leading-relaxed text-sage-600">{f.text}</p>
                    </li>
                ))}
            </ul>
        </section>
    )
}

function HowItWorks() {
    return (
        <section id="how-it-works" aria-labelledby="how-heading" className={`${gutter} scroll-mt-20 bg-sage-100/70 py-16`}>
            <div data-reveal className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="m-0 text-xs font-semibold uppercase tracking-wider text-brand-700">How it works</p>
                    <h2 id="how-heading" className="m-0 mt-2 text-[2rem] font-medium leading-tight tracking-tight">One visit, start to finish</h2>
                </div>
                <p className="m-0 max-w-sm text-sm text-sage-600">A student walks in with a fever. Here is what the nurse does in Healix.</p>
            </div>
            <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-4">
                {STEPS.map((step, i) => (
                    <li key={step.title} data-reveal style={delay(i * 0.12)} className="relative rounded-[22px] bg-white p-5 shadow-card">
                        <span className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${i === STEPS.length - 1 ? "bg-brand-800 text-white" : "bg-citron-300 text-brand-900"}`}>
                            {i + 1}
                        </span>
                        <h3 className="m-0 mt-4 text-base font-semibold">{step.title}</h3>
                        <p className="m-0 mt-2 text-sm leading-relaxed text-sage-600">{step.text}</p>
                    </li>
                ))}
            </ol>
        </section>
    )
}

function Privacy() {
    const points = [
        ["bi-person-lock", "Each role does what it needs", "Front-desk staff can check students in and book appointments, but can't record visits, change stock, or see reports and exports."],
        ["bi-journal-check", "Every look is logged", "Opening a record, a report or an export is written to an audit log admins can read."],
        ["bi-eye-slash", "Contacts stay private", "Staff phone numbers and emails are visible only to admins and to each person themselves."],
        ["bi-person-slash", "Accounts switch off", "When someone leaves, an admin switches their account off; their name stays on past visits."],
    ]
    return (
        <section id="privacy" aria-labelledby="privacy-heading" className={`${gutter} scroll-mt-20 py-16`}>
            <div data-reveal className="grid grid-cols-1 gap-8 overflow-hidden rounded-[28px] bg-brand-800 p-7 text-white sm:p-10 lg:grid-cols-[1fr_1.4fr]">
                <div>
                    <p className="m-0 text-xs font-semibold uppercase tracking-wider text-citron-300">Privacy</p>
                    <h2 id="privacy-heading" className="m-0 mt-2 text-[2rem] font-medium leading-tight tracking-tight">Health records are sensitive. Healix treats them that way.</h2>
                    <p className="m-0 mt-4 text-sm leading-relaxed text-white/75">Students' health information is visible only to the clinic staff who need it, and every access leaves a trace.</p>
                </div>
                <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
                    {points.map(([icon, title, text]) => (
                        <li key={title} className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10">
                            <i className={`bi ${icon} text-xl text-citron-300`} aria-hidden="true" />
                            <h3 className="m-0 mt-2.5 text-sm font-semibold">{title}</h3>
                            <p className="m-0 mt-1 text-[13px] leading-relaxed text-white/75">{text}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    )
}

function Closing({ onSignIn }: { onSignIn: () => void }) {
    return (
        <section aria-labelledby="closing-heading" className={`${gutter} pb-14`}>
            <div data-reveal className="flex flex-col items-start gap-5 rounded-[28px] bg-citron-200 p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10"
                >
                <div>
                    <h2 id="closing-heading" className="m-0 text-[1.75rem] font-medium leading-tight tracking-tight">Ready for today's first visit?</h2>
                    <p className="m-0 mt-2 text-sm text-sage-700">Sign in with the account your clinic admin gave you, or try the demo first.</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={onSignIn} className={lightButton}>Sign in</button>
                    <Link to="/demo" className={darkButton}>Try the demo</Link>
                </div>
            </div>
        </section>
    )
}
