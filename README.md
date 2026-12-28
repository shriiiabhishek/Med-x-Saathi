# MedSaathi

MedSaathi is a bilingual healthcare web platform for patients, doctors, pharmacies, and administrators. It includes health guidance, doctor appointments, family health records, medicines, prescriptions, lab reports, reminders, orders, invoices, and a live admin console.

## Features

### Patient portal
- English and Hindi health assistance
- Doctor directory and appointment booking
- Family member and health profile management
- Prescription and lab report uploads
- Medicine catalogue, cart, and demo checkout
- Medicine reminders and order tracking
- Delivery addresses and invoice access

### Doctor portal
- Shared doctor desk or role-based doctor access
- Appointment management
- Prescription issue and review flows
- Patient notification support

### Pharmacy portal
- Medicine inventory management
- Prescription verification
- Order status management

### Admin console
The admin console is available at `http://localhost:3000/admin`.

It provides live overview cards and graphs plus dedicated views for:
- All user accounts
- Doctors and verification status
- Pharmacies and verification status
- Medicines and stock
- Appointments
- Prescriptions
- Orders and payments
- Lab reports
- Family profiles
- Delivery addresses
- Medicine reminders
- Invoices
- Notifications
- Support complaints
- Audit logs

Use the **Refresh** button to reload the latest persisted database state.

## Local setup

### Requirements
- Node.js 20 or newer
- npm

### Install and run

```powershell
npm install --legacy-peer-deps
npm run dev
```

Open:

- Application: `http://localhost:3000`
- Admin console: `http://localhost:3000/admin`

### Build and type-check

```powershell
npm run lint
npm run build
```

The production build is generated in `dist/`.

## Environment variables

Copy `.env.example` to `.env` and configure only the integrations you need:

```text
GEMINI_API_KEY=
ADMIN_ACCESS_PASSCODE=
DOCTOR_ACCESS_PASSCODE=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
```

- `GEMINI_API_KEY` enables live Gemini health-assistant responses.
- `ADMIN_ACCESS_PASSCODE` enables passcode-based admin login.
- `DOCTOR_ACCESS_PASSCODE` configures the shared doctor portal password.
- Razorpay variables enable live payment processing. If they are unset, preview/demo payment flows are used where implemented.

Never commit `.env` or real API secrets.

## First-run admin setup

When no admin account exists, open `/admin` and use the one-time **Initial Admin Setup** form. Create the administrator name, email, and a strong password of at least eight characters.

If an admin account is already configured, sign in through the top navigation and then open the Admin Console.

The `ADMIN_ACCESS_PASSCODE` environment value can also be used for passcode login. The configured passcode or first-run setup locks after an admin account is established.

## Database

The local application uses a JSON-backed store:

```text
.medsaathi-data.json
```

It is created and updated by `server/store.ts`. The file stores users, doctors, pharmacies, medicines, appointments, prescriptions, lab reports, addresses, orders, reminders, support tickets, audit logs, notifications, family members, and invoices.

The admin overview API returns all of these collections to authorized admin sessions at:

```text
GET /api/admin/overview
```

`server.ts` uses local in-memory sessions with a 24-hour expiry. Restarting the server signs users out, while persisted database information remains in `.medsaathi-data.json`.

## Admin workflows

- Verify or reject doctors and pharmacies.
- Review support tickets and change status to open, reviewed, or resolved.
- Monitor live patient, order, appointment, prescription, and payment totals.
- Review audit events for account, verification, order, and prescription activity.
- Refresh data after registrations or transactions.

## API and server

The Express server:
- Serves the Vite development application
- Handles authentication and role authorization
- Persists application data
- Provides public directories and protected role APIs
- Hosts `/api/admin/overview` for admin reporting

Relevant source files:
- `server.ts` - Express routes and server startup
- `server/store.ts` - database store and session helpers
- `src/App.tsx` - application routing
- `src/components/AdminDashboard.tsx` - admin console
- `src/lib/api.ts` - authenticated frontend API client

## Demo and safety boundaries

The seed doctor and pharmacy directory records are preview catalog entries until individually verified. The app is not a substitute for licensed medical diagnosis or treatment. AI responses must not be presented as prescriptions or emergency care. Payment and commerce flows require valid integration and legal verification before production use.
