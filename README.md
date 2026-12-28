# Growthora Sprint & Attendance Management System (MERN)

Two modules in one project: **Sprint Updates** (morning projection / evening achieved, performance, reports, PNG exports) and **Face Attendance** (TensorFlow.js in-browser face embeddings, check-in/out, reports).

## IMPORTANT: honest status
This ZIP was produced in a sandbox **without internet access**, so `npm install` could not be run and **the app has never been started or tested end-to-end**.

What WAS verified (run in the sandbox):
- `node --check` passes on every server file.
- `cd server && npm test` → 9 passing unit tests of the performance engine, attendance status boundaries, and the 08:00 business-day rollover. They reproduce the owner's sheet: Hemalatha 58.33 %, Kusuma 36.67 %, Radha 100 %, 300/3 → 100 %.

What was NOT verified (expect to need a short debugging pass):
- Server startup against MongoDB, every REST endpoint, Mongoose behaviour.
- Client TypeScript compile (`tsc`), Vite build, rendering, mobile layout.
- **Face recognition, liveness, and PNG export** have never run in a browser. Quality/blur/brightness/liveness thresholds in `client/src/face.ts` are starting values and must be tuned on real devices and real lighting. Never treat the accuracy as 100 %.
- Browser liveness (blink/head-turn) can be bypassed (e.g. video replay). Use manual admin verification fallback and supervision for high-stakes cases.
- The Phase-1 (sprint-only) checkpoint ZIP was not produced separately; the sprint module is fully included in this ZIP.
- Automated API/integration/security tests are not written (only the engine unit tests).

## Setup
Requirements: Node 18+ (22 recommended), MongoDB 6+.
```bash
cp .env.example server/.env        # edit: MONGODB_URI, JWT_SECRET (long random), ADMIN_* (strong password)
npm run install:all
npm run models                     # one-time download of face-api model weights into client/public/models (needs internet)
npm run seed:admin                 # creates admin from env (no hard-coded password)
npm run dev:server                 # 
npm run dev:client                 # http://localhost:5173  (proxies /api)
```
Camera access needs HTTPS or `localhost`. For production serve the built client (`cd client && npm run build`) behind HTTPS and set `FRONTEND_URL`.

### Vercel + Render deployment

- In Vercel, set `VITE_API_URL` to the backend API base URL (for example, `https://sprint-pnqh.onrender.com/api`) and redeploy. If omitted, the client defaults to this project's Render API URL.
- In Render, set `FRONTEND_URL` to the exact frontend origin (for example, `https://sprint-bay.vercel.app`, without a trailing slash) so the API CORS policy accepts browser requests from Vercel.

If `loadFromUri` cannot find models, check the file names in `client/public/models` match `tiny_face_detector_model.json`, `face_landmark_68_model.json`, `face_recognition_model.json` + their `.bin` shards (the download script saves what the manifests list).

## Client records

Admins can manage clients from **Clients** and search individual records in **Client Data**. Client records include a browser field; address and note fields are not collected. The Clients page shows total records, distinct phone numbers (unique clients), and today's submissions in the configured timezone; an optional submission-date filter scopes the summary cards, and the status filter defaults to all clients. The full filtered client list can be exported to an Excel workbook. Shared intake links are reusable; submissions are validated and stored as client records. One image or PDF (up to 10 MB) is saved under `UPLOAD_DIR/clients`, while MongoDB stores its server URL and file metadata. For deployments with an ephemeral filesystem, configure `UPLOAD_DIR` to a persistent disk mount so uploaded files remain available after restarts.

## Leads CRM

Admins can manage CRM contacts from **Leads Management**. Each contact has a name and role, and can receive one update per date containing 1–100 leads, each with a shared-to name, Cold/Warm/Hot type, and optional remarks. Saving again for the same date edits that day's update; daily entries can be edited from the contact history but cannot be deleted individually. Contact list filters support name/role, date range, lead type, and shared-to name. The report preview and PNG download reflect the active filters, summarize lead totals and the most-shared-to person, and include a type-distribution pie chart. Its clearly labeled performance index maps Cold to 33%, Warm to 67%, and Hot to 100%; overall performance is the arithmetic average of the individual lead percentages (for example, Warm + Hot + Warm = 78%).

Employees submit one client lead at a time from **Lead Updates**, including client contact and requirement details, recipient, and remarks. Company names are checked for duplicates. Up to five PNG, JPEG, PDF, or Word documents (10 MB each) are written to `UPLOAD_DIR/lead-updates`; MongoDB stores their relative backend file path, authenticated download URL, name, and MIME type, never the file contents. Employees can edit or delete a lead for one hour after submission, view their submissions, and download a PNG report. The **Employee Leads** tab in admin Leads Management provides date filters, detail and document previews/downloads, and PNG, PDF, and Excel reports; the existing CRM Leads tab is unchanged.

## Employee meeting time management

Employees can record G-Meet, physical, conference, and company meetings from **Update Meet Times**, with the meeting date, start/end time, company, client, and attendee names entered as a comma-separated list. Meeting duration is calculated automatically; employees can edit their own entries for one hour after submission. Admins can review meetings by date range from **Employees Time Management** and download a PNG report with employee and attendee names (without employee IDs), meeting type, times, duration, company, and client. HR and Operations accounts need the **Employees Time Management** page permission to access the report.

## Team leader targets

Admins can create and manage teams from **Team Leader Target**. Each weekly target is divided evenly over Monday through Saturday (daily target = weekly target ÷ 6); Sunday is a holiday. Multiple daily payments are saved separately per date, with an individual timestamp and counted amount for each payment; payments can be edited or deleted. Payment amounts include 18% GST, which is excluded from the amount counted toward the target using the GST-inclusive calculation (payment ÷ 1.18, rounded to the nearest rupee); for example, ₹11,800 counts as ₹10,000. Only counted amounts contribute to daily archived totals, analytics, and PNG reports. PNG reports show today's performance, overall performance since each team's creation, and selected-period performance when a separate date range is selected. Draft teams are saved separately from active teams and do not contribute to active dashboard totals.

Admins can also use **Team Performance** to create branch-scoped teams with an automatic A/B/C series, add or edit members and roles, and set each member's weekly count targets for funding, certificate, compliance, service, and/or marketing. Each weekly record ends on a Saturday. On or after that Saturday, admins can enter or edit the archived count for every selected category, including zero. Member performance is total archived ÷ total target, capped at 100%. Selecting another Saturday opens that week's saved targets and archive history; a PNG report includes team name, member name, category targets, archived counts, and performance.

## Login flow
Admin logs in with `ADMIN_ID` + password. Admin creates employees in **Bangalore Champs** (Name, Email, Phone). IDs `Growthora261, 262, …` come from an atomic counter (never reused; delete = archive). A one-time temporary password is shown; the employee logs in with **Employee ID + password** and must set a new password first. Account lock after configurable failed attempts; rate limiting on login/face endpoints.

The central admin can open **Roles Creation** at the bottom of the admin navigation to create branches (name, address, branch login ID/password), HR accounts, and Operation Team accounts. HR and Operation Team accounts have a name, branch, login ID/password, and selected page permissions; Operation Team accounts also include an address. New branch, HR, and Operation Team accounts must change their password at first login. Branch accounts use the admin panel and can manage their own champs; champ, attendance, sprint, and related employee lead-update reports are filtered to that branch. Employees assigned to a branch can take attendance without the Bangalore office-IP restriction; existing Bangalore champs keep the existing restriction. Existing employees without a branch assignment remain central-admin-only. HR and Operation Team accounts are tied to the selected branch and can access only the pages selected at creation; both page navigation and corresponding API requests enforce those permissions.

The Attendance Dashboard flags a champ in red for one half-day cut when they are late on any three days in the current month or on three consecutive scheduled working days. The two conditions result in only one half-day cut for that champ in the month. Late status uses the configured attendance late threshold.

Champ job role defaults to **BDE** and can be changed to any role from the Champs page. BDE champs alone can submit sprint updates; other roles retain attendance and employee lead-update access across branches. Existing champs without a saved job role are treated as BDE.

## Key rules implemented
- **Business day** rolls over at the configured work start (08:00 Asia/Kolkata), server-side. Before 08:00 the "day" is still yesterday, so Morning sprint and Check-in reopen at 8:00 AM next day. Unique indexes (`employee+dateKey+session`, `employee+dateKey`) stop duplicates from tabs / direct API calls.
- **Talk time** stored as integer minutes (10–230, step 10). **Payments**: number + separate `paymentStatus` (`confirmed` | `not_confirm`); Not Confirm never counts as money.
- **Performance** (`server/services/performance.js`, single source for dashboard, reports, employee view, PNGs):
  metric % = evening achieved ÷ morning projected × 100, capped at 100; talk time weighs 25%, leads 25%, and payment 50%. Payment is excluded when either session has a zero or unconfirmed payment; its weight is not redistributed, so talk and leads contribute at most 50% combined. Statuses: No submission / Incomplete / No applicable metric / Zero achievement / Pending payment confirmation / Calculated. Alternative setting: fixed daily targets.
- **Daily totals** = sum of evening *achieved* values; payments = confirmed only.
- **Average daily performance** = mean of the calculable daily percentages. **Period performance** = per metric Σmin(achieved, projected) ÷ Σprojected over days with a projection, then apply the 25% / 25% / 50% weights without redistributing excluded metric weights.
- **Week ranges**: week-aligned to the configured week start (default Monday), clamped to the month. 1/2/3-week = Week 1..N; "Week 1–5" picks a single week; plus month and custom.
- **Attendance**: ≥7h Present; 3–6h Half Day; (6h,7h) Needs Review; <3h Absent; no checkout = In Progress. Late = check-in after 09:45 (configurable). Working hours = elapsed check-in → check-out (breaks not deducted). Non-working days/holidays are not counted absent. **Attendance % = (Present + 0.5 × Half) ÷ working days × 100.**
- **Face security**: embeddings are compared **on the server** (Euclidean distance vs configurable threshold, default 0.5) for the authenticated employee only; server stamps time; check-out is an atomic update. Embeddings are `select:false`; photos live in `server/uploads/faces/<userId>/` and are **not served statically** — only via an authorized route. Consent is stored; admin can delete biometric data; manual verification and corrections require a reason and are audit-logged.
- Note: client-side liveness result is reported by the client; the server cannot independently verify it.

## Layout
`server/` Express + Mongoose (routes contain their controllers), `client/` Vite React TS Tailwind, PNG components in `client/src/reports/`.
