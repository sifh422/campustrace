# CampusTrace — Lost & Found for Rayat Bahra University

Online lost & found desk for the Rayat Bahra University campus (NH205, Kharar, Mohali). A student who loses something reports it with photos and a map pin. Someone who finds an item lists it. The system matches the two and the desk verifies the owner before handing anything back.

**Harish Kumar** · B.Tech, Department of Computer Science & Engineering · Rayat Bahra University

📑 Presentation: [`docs/CampusTrace_Presentation.pptx`](docs/CampusTrace_Presentation.pptx)

---

## Run it (3 commands)

Needs [Node.js 22.13 or newer](https://nodejs.org).

```powershell
npm install
npm run setup
npm start
```

| | URL | Email | Password |
|---|---|---|---|
| Student | http://localhost:3000/#/login | `harish@student.campustrace` | `Harish@123` |
| Admin / desk | http://localhost:3000/#/admin-login | `harish@admin.campustrace` | `Harish@123` |
| How it works | http://localhost:3000/#/help | no login needed | |

New students can also register themselves from the login page; a roll number is required. To wipe everything and start again, run `npm run setup -- --reset`.

---

## For the teacher: what is used and where

| What | Technology | Where in the project |
|---|---|---|
| Database | **SQLite** (relational, built into Node.js) · same schema for **MySQL 8** | [`db/schema.sql`](db/schema.sql) · [`db/mysql/`](db/mysql/campustrace_mysql.sql) |
| Tables, keys, constraints | 15 tables in 3NF, PK/FK, UNIQUE, CHECK | `db/schema.sql` |
| Triggers | 18, e.g. block self-claims, auto-update status, custody log, auto-block fake claimers | `db/schema.sql` (section TRIGGERS) |
| Views | 10, e.g. public item list, map pins (UNION ALL), return history | `db/schema.sql` (section VIEWS) |
| Example SQL queries | JOIN, GROUP BY/HAVING, sub-queries, window functions, GPS distance | [`db/queries.sql`](db/queries.sql) |
| Backend | Node.js + Express REST API | [`server.js`](server.js), [`lib/`](lib) |
| Matching logic | category + GPS distance + date + keywords, scored out of 100 | [`lib/matching.js`](lib/matching.js) |
| Fake-claim rules | 10 risk rules | [`lib/fraud.js`](lib/fraud.js) |
| Frontend | HTML, CSS, JavaScript, Leaflet map (OpenStreetMap) | [`public/`](public) |
| Campus map data | Real Rayat Bahra boundary from OpenStreetMap | [`db/campus.json`](db/campus.json) |

### Main tables
`Users`, `Categories`, `Locations`, `Lost_Items`, `Found_Items`, `Match_Records`, `Claims`, `Verification`, `Notifications`. These are supported by `Storage_Points`, `Item_Images`, `Custody_Log`, `Item_Comments`, `Status_History` and `App_Settings`.

```mermaid
erDiagram
    Users ||--o{ Lost_Items : reports
    Users ||--o{ Found_Items : lists
    Users ||--o{ Claims : files
    Categories ||--o{ Lost_Items : ""
    Categories ||--o{ Found_Items : ""
    Locations ||--o{ Lost_Items : ""
    Locations ||--o{ Found_Items : ""
    Lost_Items ||--o{ Match_Records : ""
    Found_Items ||--o{ Match_Records : ""
    Found_Items ||--o{ Claims : ""
    Claims ||--o| Verification : ""
    Found_Items ||--o{ Custody_Log : ""
    Storage_Points |o--o{ Found_Items : holds
```

---

## How fake claims are stopped
1. The finder writes a **secret detail** that is never shown publicly. The claimant has to match it.
2. **10 risk rules** score every claim: no lost report, dates that don't match, too many claims, a new account, and so on.
3. Approval gives the owner a **6-digit pickup code**. At the desk, staff enter that code and the **roll number from the ID card**. If either is wrong, nothing is handed over.
4. Each rejected claim costs 15 trust points. A trigger **auto-blocks** students whose score drops below 25. A student can have at most 3 claims pending.

## Privacy
- Passwords are hashed with scrypt.
- Photos are visible only to signed-in users. Proof photos are visible only to staff.
- Phone numbers are hidden unless the user chooses to show them.
- The database and uploads stay on the local machine and are never pushed to GitHub.
