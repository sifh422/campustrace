# CampusTrace — Smart Lost & Found for Rayat Bahra University

A lost & found web app for the **Rayat Bahra University campus** (NH205, Kharar, Mohali, Punjab). Students report what they lost or found, with photos and a map pin. CampusTrace matches lost reports to found items, tracks who is holding each item, flags suspicious claims, and the lost & found desk verifies the owner before handing anything over.

Made by **Harish Kumar** · B.Tech CSE

**Stack:** Node.js (Express) · SQLite (built into Node, nothing extra to install) · HTML/CSS/JS · Leaflet + OpenStreetMap maps, with links that open in Google Maps
**MySQL version of the schema:** [`db/mysql/campustrace_mysql.sql`](db/mysql/campustrace_mysql.sql)
**Presentation:** [`docs/CampusTrace_Presentation.pptx`](docs/CampusTrace_Presentation.pptx)

---

## Running it

Requirements: **Node.js 22.13+** (uses the built-in `node:sqlite` module).

```powershell
npm install
npm run setup
npm start
```

Then open http://localhost:3000.

`npm run setup` creates an **empty** database set up for Rayat Bahra University:
- the real campus boundary and centre from OpenStreetMap
- item categories
- one hand-in desk
- one admin account

It creates no sample people and no sample items.

- **Admin login:** a random password is written to `data/admin-login.txt` on your computer. That file is never committed. To choose your own instead, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before running setup.
- **Everyone else:** students and staff register from the sign-up page. An admin can promote a user to *staff* (desk duty) from **Users**.
- **Start over:** `npm run setup -- --reset`
- **Phone:** connect the phone to the same Wi-Fi and open `http://<your-PC-IP>:3000`.

### Adding your campus buildings
OpenStreetMap has the university boundary but not the individual buildings. Sign in as admin, open **Places, desks & categories → Places & GPS**, and tap the map to add each building (Library, hostels, blocks, canteen, main gate…). You can also paste coordinates from Google Maps: right-click a spot and copy the coordinates. Rename or move the hand-in desk under **Storage desks**.

---

## Features

| Area | What it does |
|---|---|
| **Report lost / list found** | Up to 6 photos per report (gallery or phone camera, resized automatically). Place, exact spot and a **GPS map pin** (tap the map or use "my location"). Reward amount for lost items. Secret verification detail for found items. |
| **Custody tracking** | Every found item shows **who listed it** and **who holds it now**: finder → dropped at a desk → receipt confirmed by staff → moved between desks → handed to the owner. Each step is logged with the person and the time. |
| **Matching engine** | Scores every lost↔found pair out of 100: category 35 · location 25 (same place, ≤100 m by GPS, same building, ≤300 m, same zone) · date 20 · keywords 20. The GPS distance is computed in SQL with the haversine formula. |
| **Campus map** | Real Rayat Bahra campus boundary. Every open report and desk is a pin, and each links to Google Maps for directions. |
| **Search & filters** | Text, category, place, zone, status, date range, "with photos". Sort and switch between grid and list view. |
| **Claims & verification** | Claim with a description, proof and an optional proof photo. Staff compare it side by side with the finder's secret detail and the owner's private marks. |
| **Fake-claim detection** | 10 rules give each claim a risk score. A rejected claim costs 15 trust points and a successful return adds 5. Students whose trust drops below 25 are blocked automatically. |
| **Comments & sightings** | Anyone can post a tip on a report, and the owner is notified. |
| **Notifications** | Match found, claim filed or decided, item returned, new comment, custody change. |
| **Edit / close / delete** | Owners manage their own listings and photos. |
| **Share & poster** | Share link, plus a printable LOST/FOUND poster with a QR code. |
| **Profile** | Edit your details, choose whether to show your phone, change your password, see your trust score. |
| **Mobile-friendly** | Bottom navigation with a "+" button, slide-out menu, collapsible filters, dark mode, installable as a PWA. |
| **Admin** | Dashboard charts, desk workload, custody desk, users (role, block), places with a GPS editor, desks, categories, campus settings, CSV export. |

## Privacy and security

- Passwords are hashed with **scrypt**. Sessions are signed with a random secret generated on first run and kept in `data/`, which is not in git.
- Each person signs in to their own account. There are no shared demo accounts, and repeated failed logins are blocked for 15 minutes.
- Uploaded photos are served only to signed-in users. **Claim proof photos** (bills, ID) are visible only to desk staff.
- A found item's **secret detail** and a lost item's **identifying marks** are shown only to the reporter and to staff. They never appear in listings.
- Phone numbers stay hidden unless the user turns on "Show my phone".
- The database, uploads, admin password and session secret all live in `data/` and `uploads/`, and both are in `.gitignore`.

---

## Database design

**15 tables (3NF), 18 triggers, 10 views, 16 indexes.** See [`db/schema.sql`](db/schema.sql), which documents each one.

| Table | Purpose |
|---|---|
| `Users` | Students, staff, admins (`UNIQUE` email and roll number, `CHECK` role and trust score) |
| `Categories` | Item types and holding period |
| `Locations` | Campus places with latitude/longitude (`CHECK` ranges) |
| `Storage_Points` | Hand-in desks |
| `Lost_Items` / `Found_Items` | Reports, with optional exact pin, reward and custody state |
| `Item_Images` | Photos (max 6 per report, enforced by a trigger) |
| `Custody_Log` | Chain of custody |
| `Match_Records` | Lost↔found pairs with score breakdown and distance |
| `Claims` / `Verification` | Ownership claims and staff checks |
| `Item_Comments` | Tips and sightings |
| `Notifications` | In-app alerts |
| `Status_History` | Audit trail written only by triggers |
| `App_Settings` | Campus name, centre and boundary |

```mermaid
erDiagram
    Users ||--o{ Lost_Items : reports
    Users ||--o{ Found_Items : lists
    Users ||--o{ Claims : files
    Users ||--o{ Verification : performs
    Users ||--o{ Item_Comments : writes
    Users ||--o{ Notifications : receives
    Categories ||--o{ Lost_Items : classifies
    Categories ||--o{ Found_Items : classifies
    Locations ||--o{ Lost_Items : "last seen at"
    Locations ||--o{ Found_Items : "found at"
    Locations ||--o{ Storage_Points : "located at"
    Storage_Points |o--o{ Found_Items : holds
    Found_Items ||--o{ Custody_Log : "custody chain"
    Lost_Items ||--o{ Item_Images : photos
    Found_Items ||--o{ Item_Images : photos
    Lost_Items ||--o{ Match_Records : "candidate for"
    Found_Items ||--o{ Match_Records : "candidate for"
    Found_Items ||--o{ Claims : "claimed via"
    Claims ||--o| Verification : "verified by"
```

Useful queries are in [`db/queries.sql`](db/queries.sql).

---

## Project structure

```
server.js              Express server + REST API
lib/                   database connection, auth, matching engine, fake-claim rules, notifications
db/schema.sql          tables, constraints, indexes, triggers, views
db/setup.js            first-time setup (campus, categories, desk, admin)
db/campus.json         Rayat Bahra campus boundary and places (© OpenStreetMap contributors, ODbL)
db/queries.sql         useful SQL queries
db/mysql/              the same design for MySQL 8
public/                frontend
docs/                  presentation and screenshots
```

Map data © OpenStreetMap contributors, available under the Open Database Licence.
