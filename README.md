# New Sangam Diagnostic Centre – Pathology Suite

React + Vite laboratory workflow (patients → booking → result entry → reports → billing),
built in the same project structure and workflow as the Cell Cited pathology frontend,
branded for **New Sangam Diagnostic Centre** with a Gold & Crimson theme taken from the logo.

## Run

```bash
# Terminal 1
cd ../sangam-pathology-backend/sangam-pathology-backend
npm start

# Terminal 2
cd ../../sangam-pathology-frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

The frontend calls `http://localhost:5000/api/v1` by default. For a deployed
backend, copy `.env.example` to `.env` and set `VITE_API_URL` to its full API
v1 URL before starting Vite.

## Login

Use a staff account configured in the backend database. Authentication, password
resets, and profile updates are handled by the API.

## Data

Patients, reports, doctors, billing, laboratory details, test catalogue, result
configuration, and formulas are read from and saved to the backend API. The browser
only retains the signed-in session token and UI preferences; it is not the source of
record data.

## Structure

```
src/
  api.js                  authenticated backend API client
  context/AppContext.jsx  all state + workflow handlers
  services/               legacy local migration helpers
  data/sangamCatalogue.js Sangam test list, rates, ranges, panels
  components/             auth, dashboard, patients, booking, results, reports,
                          billing, catalogue, doctors, business, profile, settings, common
  theme.css               Gold & Crimson brand theme
public/                   logo, report.jpeg letterhead stationery, doctor signature
```

## Printing

* **Report** – Reports → Preview → choose *With letterhead* (prints on `public/report.jpeg`)
  or *Without letterhead* (pre-printed paper) → Print report / Share PDF. 7 tests per page,
  grouped by panel/department, HIGH/LOW flags, signature on the last page of each group.
* **Bill** – Billing → collect payment → View / Print Invoice.
