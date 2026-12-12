# TicketTide – Event Ticket Management (MSSQL)

```
script.sql                  your original database script (tables, views, sp_CreateBooking, sp_RegisterUser)
02_rbac_and_app_procs.sql   role-based access + the procedures/views the web app needs (run after script.sql)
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

### How the single-page app works
1. Every page address (`/`, `/events/7`, `/bookings`, ...) returns the same `index.html`.
2. `main.js` asks `GET /api/me` who is logged in and draws the navigation.
3. The router finds the URL in `routes.js`. It checks the guard (logged in? right permission?), then loads that page's module the first time it is needed.
4. The page calls the API with `fetch`. The server checks the role again and runs a view or stored procedure.
5. Links and the back button switch screens without reloading the page. Each screen gets a new container element, so its event listeners are removed when you leave it.

Page modules all look the same:
```js
export const title = 'My bookings';
export default async function ({ view, params, query }) {
  const data = await get('/my/bookings');   // call the API
  render(view, html`<h1>My bookings</h1> ...`);  // draw the screen
  on(view, 'click', '[data-cancel]', ...);   // handle buttons
}
```
To add a screen: create `js/pages/x.js` and add one line to `js/routes.js`.

The same `/api` can later serve the mobile apps.

## 1. Set up the database

In SSMS (or with `sqlcmd`) run, in this order:

1. `script.sql` – creates the `TicketTide` database (skip it if the database already exists)
2. `02_rbac_and_app_procs.sql` – adds RBAC; safe to run more than once

```powershell
sqlcmd -S localhost -E -C -I -i 02_rbac_and_app_procs.sql
```

SQL Server must allow **SQL Server and Windows authentication** (mixed mode), because the web app logs in as the SQL login `tickettide_app`.

## 2. Run the web app

Needs Node.js 18+ and "ODBC Driver 18 for SQL Server" (installed with SQL Server tools).

```powershell
cd web
npm install
npm start
```

Open http://localhost:3000. The database settings are in `web/.env`.

### Demo accounts

| Role      | Email                  | Password      |
|-----------|------------------------|---------------|
| Admin     | admin@tickettide.com   | admin123      |
| Organizer | sara@gmail.com         | password123   |
| Organizer | jawad@gmail.com        | password123   |
| Customer  | ali@gmail.com          | password123   |
| Customer  | salman@gmail.com       | password123   |

## 3. How role-based access works

**Before:** `users.role` existed with a CHECK (Customer/Organizer/Admin), and only `sp_CreateBooking` checked the role. Anyone could register as Admin, there was no Admin user, and there were no database permissions.

**Now, on two levels:**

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

## 4. Features by role

- **Customer:** browse events, choose seats on a seat map, book (seats are held), pay (simulated), cancel (creates a refund request if already paid), join the waitlist when an event is sold out.
- **Organizer:** create events (seats and prices are generated from the venue), change their own event's status, see seats sold and revenue.
- **Admin:** manage users and roles, add venues and seat rows, approve or reject refunds, see all reports, and cancel any booking or event.

## Changes made to existing objects
- `sp_CreateBooking`: now uses the permission check, and marks held seats `Unavailable` so the same seat can't be selected twice.
- `sp_RegisterUser`: blocks self-registration as Admin (new optional `@CreatedByUserID` parameter).
- `vw_EventDetails` and `vw_EventRevenue`: added columns (OrganizerID, VenueID, seat counts). Existing columns did not change.
- The demo users' plain-text passwords were replaced with bcrypt hashes. A new admin user was added, and `jawad`'s role was renamed from `organizer` to `Organizer`.
