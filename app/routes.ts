import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
    index('routes/home.tsx'),
    // route('home', 'routes/home.tsx'),
    route("patients", "routes/patients.tsx"),
    route("appointments", "routes/appointments.tsx"),
    route("inventory", "routes/inventory.tsx"),
    route("staff", "routes/staff.tsx"),
    route("reports", "routes/reports.tsx"),
    route("patientdetails/:id", 'routes/patientdetails.tsx'),
    route('patientsummary/:id', 'routes/patientsummary.tsx'),
    route('addappointment', 'routes/addappointment.tsx'),
    route('itemdetails/:id', 'routes/itemdetails.tsx'),
    route('patientreport', 'routes/patientreports.tsx'),
    route('inventoryreport', 'routes/inventoryreport.tsx'),
    route('appointmentreports', 'routes/appointmentreports.tsx'),
    route('addnewpatient', 'routes/addnewpatient.tsx'),
    route('others', 'routes/others.tsx'),
    route('records', 'routes/records.tsx'),
    route('profile', 'routes/userprofile.tsx'),
    route('demo', 'routes/demo.tsx'),
    // Passes requests on to the Healix API, so the session cookie stays on this site.
    route("api/*", "routes/api.ts"),
] satisfies RouteConfig;
