# New Sangam Diagnostic Centre – Pathology Suite

React + Vite laboratory workflow (patients → booking → result entry → reports → billing),
built in the same project structure and workflow as the Cell Cited pathology frontend,
branded for **New Sangam Diagnostic Centre** with a Gold & Crimson theme taken from the logo.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

## Login (unchanged)

| Username | Password    |
|----------|-------------|
| admin    | Sangam@2026 |

(`newsangam072@gmail.com` also works as the username.) Change the password from *System Settings*.

## Data

There is no backend. All records (patients, reports, doctors, billing) and the test catalogue
(1,159 tests + LFT/KFT/Lipid/Thyroid/CBC/Iron/Electrolyte panels) are stored in this browser's
localStorage. Records saved by the previous Sangam app (`sangamRkWorkflow`) are imported
automatically the first time this app opens in the same browser.
Use the same browser/profile, and do not clear site data, or the records are lost.

## Structure

```
src/
  api.js                  local data layer (same method names as the backend client)
  context/AppContext.jsx  all state + workflow handlers
  services/               catalogueStore (tests/panels), localAuth (login)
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
