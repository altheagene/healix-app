import React from "react";
import { apiFetch } from "../api";

/*
 * Admins only: a warning on the dashboard when sign-ins in the last day look like an
 * attack (lockouts, many failures on one account, wrong two-step codes, many addresses).
 * Worked out by /securityalerts from the audit log; nothing shows on a quiet day.
 */

type Summary = {
    hours: number;
    failed_sign_ins: number;
    wrong_codes: number;
    lockouts: number;
    accounts: { account: string; failures: number; lockouts: number }[];
    addresses: { ip_address: string; attempts: number }[];
    alerts: string[];
};

export default function SecurityAlerts() {
    const [summary, setSummary] = React.useState<Summary | null>(null);
    const [open, setOpen] = React.useState(false);

    React.useEffect(() => {
        if (localStorage.getItem("admin") !== "true") return;
        apiFetch("/securityalerts")
            .then(response => (response.ok ? response.json() : null))
            .then(data => setSummary(data && Array.isArray(data.alerts) ? data : null))
            .catch(() => {});
    }, []);

    if (!summary || summary.alerts.length === 0) return null;
    return (
        <section role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
            <div className="flex items-start gap-3">
                <i className="bi bi-shield-exclamation mt-0.5 text-lg" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                    <h2 className="m-0 text-base font-semibold">Unusual sign-in activity in the last {summary.hours} hours</h2>
                    <ul className="m-0 mt-1 list-disc pl-5">
                        {summary.alerts.map(alert => <li key={alert}>{alert}</li>)}
                    </ul>
                    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
                        className="mt-2 rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100">
                        {open ? "Hide details" : "Show details"}
                    </button>
                    {open && (
                        <div className="mt-2 grid gap-4 sm:grid-cols-2">
                            <div>
                                <h3 className="m-0 text-xs font-semibold uppercase tracking-wide">Accounts tried</h3>
                                <ul className="m-0 mt-1 list-none p-0">
                                    {summary.accounts.map(a => (
                                        <li key={a.account}>{a.account}: {a.failures} failed{a.lockouts ? `, ${a.lockouts} locked out` : ""}</li>
                                    ))}
                                </ul>
                            </div>
                            <div>
                                <h3 className="m-0 text-xs font-semibold uppercase tracking-wide">From addresses</h3>
                                <ul className="m-0 mt-1 list-none p-0">
                                    {summary.addresses.map(a => <li key={a.ip_address}>{a.ip_address}: {a.attempts}</li>)}
                                </ul>
                            </div>
                            <p className="m-0 text-xs sm:col-span-2">
                                The full record is in the audit log. If an account you know is on this list, ask its
                                owner to change their password; that also signs out other devices.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
