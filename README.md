<div align="center">

# 🎟️ TicketTide

**Event ticket management system built on Microsoft SQL Server**

Browse events · pick seats on a live seat map · pay · manage events, venues, refunds and users. Every action is protected by role-based access control enforced **inside the database**.

![SQL Server](https://img.shields.io/badge/SQL%20Server-2025-CC2927?logo=microsoftsqlserver&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla%20JS-SPA-F7DF1E?logo=javascript&logoColor=black)
![License](https://img.shields.io/badge/license-MIT-blue)

<br>

<img src="docs/screenshots/01-home.png" alt="TicketTide home page with upcoming events" width="900">

</div>

---

## ✨ Highlights

| | |
|---|---|
| 🪑 **Interactive seat map** | Pick seats on a live stage layout with VIP pricing, a running total, and protection against two people booking the same seat |
| 🔐 **Two-level RBAC** | Roles and permissions live in SQL tables, every stored procedure checks them, and the app's SQL login can't touch tables directly |
| 🧾 **Full booking lifecycle** | Hold → pay → confirm → cancel → refund request → admin approval, plus waitlists for sold-out events |
| 📊 **Role dashboards** | Organizers see their own sales; admins see revenue, bookings, payments, users, venues and refunds |
| ⚡ **Single-page app** | One `index.html`, a History-API router with clean URLs, and code for each screen loaded only when opened. No framework and no build step |
| 📱 **Responsive** | Works on phones, tablets and desktops |

---

## 📸 Screenshots

### Customer

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/02-seat-map.png" alt="Seat map with selected seats"></td>
    <td width="50%"><img src="docs/screenshots/03-my-bookings.png" alt="My bookings with pay and cancel"></td>
  </tr>
  <tr>
    <td align="center"><b>Seat map</b> — choose seats, see the total, book</td>
    <td align="center"><b>My bookings</b> — pay, cancel, track waitlists</td>
  </tr>
</table>

### Organizer

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/04-organizer.png" alt="Organizer dashboard"></td>
    <td width="50%"><img src="docs/screenshots/05-create-event.png" alt="Create event form"></td>
  </tr>
  <tr>
    <td align="center"><b>My events</b> — seats sold and revenue per event</td>
    <td align="center"><b>Create event</b> — seats generated from the venue</td>
  </tr>
</table>

### Admin

<img src="docs/screenshots/06-admin-reports.png" alt="Admin reports dashboard">
<p align="center"><b>Reports</b> — total revenue, revenue by event, all bookings and payments</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/08-admin-users.png" alt="User and role management"></td>
    <td width="50%"><img src="docs/screenshots/07-admin-refunds.png" alt="Refund approvals"></td>
  </tr>
  <tr>
    <td align="center"><b>Users</b> — create users and change roles</td>
    <td align="center"><b>Refunds</b> — approve or reject refund requests</td>
  </tr>
</table>

<details>
<summary><b>More: roles matrix and login</b></summary>
<br>
<img src="docs/screenshots/09-roles.png" alt="Roles and permissions matrix read live from the database">
<p align="center"><b>Roles &amp; permissions</b> — read live from the <code>RolePermissions</code> table</p>
<img src="docs/screenshots/10-login.png" alt="Login page">
</details>

### On mobile

<img src="docs/screenshots/11-mobile.png" alt="TicketTide on mobile: events, seat map and bookings">

---

## 🏗️ Architecture

```mermaid
flowchart LR
    B["🌐 Browser<br/>index.html + ES modules<br/>(router, pages)"] -- "fetch JSON /api/*" --> S["🟢 Node.js / Express<br/>session + role checks"]
    S -- "EXEC procedures<br/>SELECT views" --> D[("🗄️ SQL Server<br/>TicketTide")]
    D -. "fn_UserHasPermission()<br/>checks every write" .-> D
```

- The **browser** never talks to the database. It calls a small JSON API.
- The **server** checks the user's role, then only **runs stored procedures** or **reads views**.
- The **database** checks permissions again inside every procedure. Its SQL login (`tickettide_app`) is **denied** direct table access.

---

## 📁 Project structure

```
script.sql                  database: tables, views, sp_CreateBooking, sp_RegisterUser, sample data
02_rbac_and_app_procs.sql   role-based access + the procedures/views the web app needs (run after script.sql)
docs/screenshots/           images used in this README
web/                        single-page web app (talks ONLY to SQL Server)
  server.js                 Express: JSON API under /api + returns index.html for every page address
  db.js                     SQL Server connection; runs views and stored procedures only
  public/
    index.html              the ONLY html file (empty shell: nav, message box, page outlet)
    css/style.css           the stylesheet
    js/main.js              entry point: load the user -> draw nav -> start the router
    js/routes.js            list of all screens, their URLs and the permission each needs
    js/nav.js               top navigation (links shown per role)
    js/core/router.js       History-API router: clean URLs, back/forward, guards, lazy loading
    js/core/api.js          fetch() wrapper for the JSON API
    js/core/html.js         html`` template that escapes all data (XSS protection)
    js/core/session.js      logged-in user + can('permission')
    js/core/action.js       run(): disable buttons, call API, show result, handle logout
    js/core/flash.js        success / error messages
    js/core/dom.js          event delegation + form helpers
    js/core/format.js       money, dates, status badges
    js/core/views.js        loading / not found / access denied screens
    js/pages/*.js           one ES module per screen
```

<details>
<summary><b>How the single-page app works</b></summary>

1. Every page address (`/`, `/events/7`, `/bookings`, ...) returns the same `index.html`.
2. `main.js` asks `GET /api/me` who is logged in and draws the navigation.
3. The router finds the URL in `routes.js`. It checks the guard (logged in? right permission?), then loads that page's module the first time it is needed.
4. The page calls the API with `fetch`. The server checks the role again and runs a view or stored procedure.
5. Links and the back button switch screens without reloading the page. Each screen gets a new container element, so its event listeners are removed when you leave it.

Page modules all look the same:
```js
export const title = 'My bookings';
export default async function ({ view, params, query }) {
  const data = await get('/my/bookings');        // call the API
  render(view, html`<h1>My bookings</h1> ...`);  // draw the screen
  on(view, 'click', '[data-cancel]', ...);        // handle buttons
}
```
To add a screen: create `js/pages/x.js` and add one line to `js/routes.js`.
</details>

---

## 🚀 Getting started

### 1. Set up the database

In SSMS (or with `sqlcmd`) run, in this order:

1. `script.sql` – creates the `TicketTide` database (skip it if the database already exists)
2. `02_rbac_and_app_procs.sql` – adds RBAC; safe to run more than once

```powershell
sqlcmd -S localhost -E -C -I -i 02_rbac_and_app_procs.sql
```

SQL Server must allow **SQL Server and Windows authentication** (mixed mode), because the web app logs in as the SQL login `tickettide_app`.

> ⚠️ If you run `script.sql` again later, run `02_rbac_and_app_procs.sql` straight after it.

### 2. Run the web app

Needs Node.js 18+ and "ODBC Driver 18 for SQL Server" (installed with SQL Server tools).

```powershell
cd web
copy .env.example .env
npm install
npm start
```

Open http://localhost:3000. The database settings are in `web/.env`.

> 🔑 The SQL password in `.env.example` and `02_rbac_and_app_procs.sql` is a demo value. Change it in both places for any real deployment.

### Demo accounts

| Role      | Email                  | Password      |
|-----------|------------------------|---------------|
| Admin     | admin@tickettide.com   | admin123      |
| Organizer | sara@gmail.com         | password123   |
| Organizer | jawad@gmail.com        | password123   |
| Customer  | ali@gmail.com          | password123   |
| Customer  | salman@gmail.com       | password123   |

---

## 🔐 How role-based access works

### a) Application RBAC, stored in the database
- Tables `Roles`, `Permissions`, `RolePermissions`, and a foreign key from `users.role` to `Roles`.
- `dbo.fn_UserHasPermission(@UserID, 'permission.code')` returns 1 or 0.
- Every procedure that changes data takes the acting `@UserID` and checks permission first, e.g.
  `sp_CreateEvent` needs `event.create`, `sp_ProcessRefund` needs `refund.process`.
  Ownership is checked too: an organizer can only change **their own** events (`event.manage.own`), but an admin can change any event (`event.manage.any`).
- `sp_RegisterUser` refuses to create an Admin unless an existing admin is creating it.

| Permission         | Customer | Organizer | Admin |
|--------------------|:-------:|:--------:|:----:|
| event.view         | ✔ | ✔ | ✔ |
| booking.create     | ✔ |   |   |
| booking.cancel.own | ✔ |   |   |
| booking.cancel.any |   |   | ✔ |
| payment.make       | ✔ |   |   |
| waitlist.join      | ✔ |   |   |
| event.create       |   | ✔ | ✔ |
| event.manage.own   |   | ✔ |   |
| event.manage.any   |   |   | ✔ |
| report.view.own    |   | ✔ | ✔ |
| report.view.all    |   |   | ✔ |
| venue.manage       |   |   | ✔ |
| user.manage        |   |   | ✔ |
| refund.process     |   |   | ✔ |

The web app also reads these permissions at login to show or hide menu items and block pages (HTTP 403). After logging in, click your name to see the matrix.

### b) SQL Server security (GRANT / DENY)
- Login + user `tickettide_app` → member of database role `tt_web_app`.
- `tt_web_app` may **only** `EXECUTE` the stored procedures and `SELECT` from the views.
  `SELECT/INSERT/UPDATE/DELETE` on all tables is **denied**. Test it:
  `SELECT * FROM users` as `tickettide_app` → *The SELECT permission was denied*.
- `tt_reporting` – read-only role for the reporting views (add an analyst login to it if needed).

---

## 👥 Features by role

- **Customer:** browse events, choose seats on a seat map, book (seats are held), pay (simulated), cancel (creates a refund request if already paid), join the waitlist when an event is sold out.
- **Organizer:** create events (seats and prices are generated from the venue), change their own event's status, see seats sold and revenue.
- **Admin:** manage users and roles, add venues and seat rows, approve or reject refunds, see all reports, and cancel any booking or event.

<details>
<summary><b>Changes made to the original database objects</b></summary>

- `sp_CreateBooking`: now uses the permission check, and marks held seats `Unavailable` so the same seat can't be selected twice.
- `sp_RegisterUser`: blocks self-registration as Admin (new optional `@CreatedByUserID` parameter).
- `vw_EventDetails` and `vw_EventRevenue`: added columns (OrganizerID, VenueID, seat counts). Existing columns did not change.
- The demo users' plain-text passwords were replaced with bcrypt hashes. A new admin user was added, and `jawad`'s role was renamed from `organizer` to `Organizer`.
</details>

---

<div align="center">
<sub>Built as a database systems project · Payments are simulated — no real money is charged · Screenshots use sample data</sub>
</div>
