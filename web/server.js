// TicketTide web server
// - Serves the single-page app (index.html + ES modules) from /public
// - Exposes a JSON API under /api that the pages call with fetch()
// - Talks to SQL Server only through views and stored procedures
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { sql, query, exec, userMessage } = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' },
  })
);

const api = express.Router();
app.use('/api', api);

// ---------- helpers ----------
const me = (req) => req.session.user.id;
const int = (v) => parseInt(v, 10);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Wrap a handler: any error becomes { error: "..." } JSON
function handle(fn) {
  return async (req, res) => {
    try {
      const data = await fn(req, res);
      if (!res.headersSent) res.json(data === undefined ? { ok: true } : data);
    } catch (err) {
      if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
      res.status(400).json({ error: userMessage(err) });
    }
  };
}

// RBAC middleware (UI level; every procedure checks again in the DB)
function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please log in first.' });
  next();
}
function requirePerm(...perms) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please log in first.' });
    if (!perms.some((p) => req.session.user.permissions.includes(p)))
      return res.status(403).json({ error: 'Your role (' + req.session.user.role + ') is not allowed to do this.' });
    next();
  };
}

// ======================= AUTH =======================
api.get('/me', (req, res) => res.json({ user: req.session.user || null }));

api.post('/login', handle(async (req) => {
  const { email, password } = req.body || {};
  const { rows } = await exec('sp_GetLoginInfo', { Email: String(email || '').trim() });
  const u = rows[0];
  if (!u || !(await bcrypt.compare(String(password || ''), u.PasswordHash)))
    throw new HttpError(401, 'Wrong email or password.');
  const perms = await exec('sp_GetUserPermissions', { UserID: u.userID });
  const user = {
    id: u.userID,
    name: u.FullName,
    email: u.Email,
    role: u.Role,
    permissions: perms.rows.map((r) => r.PermissionCode),
  };
  await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
  req.session.user = user;
  return { user };
}));

api.post('/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

api.post('/register', handle(async (req) => {
  const { fullName, email, password, role } = req.body || {};
  if (!fullName || !email || !password || String(password).length < 6)
    throw new HttpError(400, 'Fill in all fields. Password must be at least 6 characters.');
  // public sign-up: Customer or Organizer only (the procedure blocks Admin too)
  const safeRole = role === 'Organizer' ? 'Organizer' : 'Customer';
  await exec('sp_RegisterUser', {
    FullName: String(fullName).trim(), Email: String(email).trim(),
    PasswordHash: await bcrypt.hash(String(password), 10), Role: safeRole,
  }, { NewUserID: sql.Int });
}));

// ======================= EVENTS (everyone) =======================
api.get('/events', handle(async () => {
  const events = await query(
    `SELECT * FROM vw_EventDetails WHERE EventStatus = 'Upcoming' AND EventDate > GETDATE() ORDER BY EventDate`);
  return { events };
}));

api.get('/events/:id', handle(async (req) => {
  const id = int(req.params.id);
  const [event] = await query('SELECT * FROM vw_EventDetails WHERE EventID = @id', { id });
  if (!event) throw new HttpError(404, 'Event not found.');
  const seats = await query(
    'SELECT * FROM vw_EventSeatMap WHERE EventID = @id ORDER BY RowLabel, SeatNumber', { id });
  const open = event.EventStatus === 'Upcoming' && new Date(event.EventDate) > new Date();
  return { event, seats, open };
}));

// ======================= CUSTOMER =======================
api.post('/events/:id/book', requirePerm('booking.create'), handle(async (req) => {
  const seats = Array.isArray(req.body.seats) ? req.body.seats.map(int).filter((n) => n > 0) : [];
  const { output } = await exec('sp_CreateBookingFromList',
    { UserID: me(req), EventID: int(req.params.id), SeatIDs: seats.join(',') },
    { BookingID: sql.Int });
  return { bookingId: output.BookingID };
}));

api.post('/events/:id/waitlist', requirePerm('waitlist.join'), handle(async (req) => {
  await exec('sp_JoinWaitlist', { UserID: me(req), EventID: int(req.params.id) });
}));

api.get('/my/bookings', requirePerm('booking.create'), handle(async (req) => {
  const bookings = await query(
    'SELECT * FROM vw_BookingSummary WHERE UserID = @u ORDER BY BookingDate DESC', { u: me(req) });
  const waitlists = await query(
    'SELECT * FROM vw_WaitlistDetails WHERE UserID = @u ORDER BY JoinedAt DESC', { u: me(req) });
  return { bookings, waitlists };
}));

api.post('/bookings/:id/pay', requirePerm('payment.make'), handle(async (req) => {
  await exec('sp_MakePayment',
    { UserID: me(req), BookingID: int(req.params.id), PaymentMethod: String(req.body.method || 'Card') });
}));

api.post('/bookings/:id/cancel', requirePerm('booking.cancel.own', 'booking.cancel.any'), handle(async (req) => {
  await exec('sp_CancelBooking', { UserID: me(req), BookingID: int(req.params.id) });
}));

// ======================= ORGANIZER =======================
api.get('/organizer/events', requirePerm('report.view.own'), handle(async (req) => {
  const events = await query(
    'SELECT * FROM vw_EventRevenue WHERE OrganizerID = @u ORDER BY EventDate DESC', { u: me(req) });
  return { events };
}));

api.get('/venues', requirePerm('event.create', 'venue.manage'), handle(async () => {
  return { venues: await query('SELECT * FROM vw_VenueList ORDER BY venueName') };
}));

api.post('/events', requirePerm('event.create'), handle(async (req) => {
  const b = req.body || {};
  // <input type="datetime-local"> gives 'YYYY-MM-DDTHH:mm'
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(b.date || ''));
  if (!m) throw new HttpError(400, 'Please pick a valid date and time.');
  const { output } = await exec('sp_CreateEvent', {
    UserID: me(req),
    VenueID: int(b.venueId),
    EventName: String(b.name || '').trim(),
    Description: String(b.description || '').trim(),
    EventDate: m[1] + ' ' + m[2] + ':00',
    RegularPrice: parseFloat(b.regularPrice) || 0,
    VipPrice: parseFloat(b.vipPrice) || 0,
  }, { NewEventID: sql.Int });
  return { eventId: output.NewEventID };
}));

api.post('/events/:id/status', requirePerm('event.manage.own', 'event.manage.any'), handle(async (req) => {
  await exec('sp_UpdateEventStatus',
    { UserID: me(req), EventID: int(req.params.id), NewStatus: String(req.body.status || '') });
}));

// ======================= ADMIN =======================
api.get('/admin/users', requirePerm('user.manage'), handle(async () => {
  return { users: await query('SELECT * FROM vw_UserList ORDER BY userID') };
}));

api.post('/admin/users', requirePerm('user.manage'), handle(async (req) => {
  const { fullName, email, password, role } = req.body || {};
  if (!fullName || !email || !password || String(password).length < 6)
    throw new HttpError(400, 'Fill in all fields. Password must be at least 6 characters.');
  await exec('sp_RegisterUser', {
    FullName: String(fullName).trim(), Email: String(email).trim(),
    PasswordHash: await bcrypt.hash(String(password), 10), Role: String(role), CreatedByUserID: me(req),
  }, { NewUserID: sql.Int });
}));

api.post('/admin/users/:id/role', requirePerm('user.manage'), handle(async (req) => {
  await exec('sp_ChangeUserRole',
    { UserID: me(req), TargetUserID: int(req.params.id), NewRole: String(req.body.role || '') });
}));

api.post('/admin/venues', requirePerm('venue.manage'), handle(async (req) => {
  const b = req.body || {};
  await exec('sp_AddVenue', {
    UserID: me(req), VenueName: String(b.name || '').trim(),
    Address: String(b.address || '').trim(), Capacity: int(b.capacity) || 0,
  }, { NewVenueID: sql.Int });
}));

api.post('/admin/venues/:id/seats', requirePerm('venue.manage'), handle(async (req) => {
  const b = req.body || {};
  await exec('sp_AddSeatRow', {
    UserID: me(req), VenueID: int(req.params.id),
    RowLabel: String(b.row || '').trim().toUpperCase(),
    SeatCount: int(b.count) || 0, SeatType: String(b.type || ''),
  });
}));

api.get('/admin/refunds', requirePerm('refund.process'), handle(async () => {
  const refunds = await query(
    `SELECT * FROM vw_RefundDetails ORDER BY CASE WHEN RefundStatus = 'Pending' THEN 0 ELSE 1 END, RefundID DESC`);
  return { refunds };
}));

api.post('/admin/refunds/:id', requirePerm('refund.process'), handle(async (req) => {
  await exec('sp_ProcessRefund', { UserID: me(req), RefundID: int(req.params.id), Approve: req.body.approve === true });
}));

api.get('/admin/reports', requirePerm('report.view.all'), handle(async () => {
  const revenue = await query('SELECT * FROM vw_EventRevenue ORDER BY EventDate DESC');
  const bookings = await query('SELECT * FROM vw_BookingSummary ORDER BY BookingDate DESC');
  const payments = await query('SELECT * FROM vw_PaymentDetails ORDER BY PaymentDate DESC');
  return { revenue, bookings, payments };
}));

api.get('/roles', requireLogin, handle(async () => {
  return { rows: await query('SELECT * FROM vw_RolePermissions ORDER BY PermissionCode, RoleName') };
}));

api.use((req, res) => res.status(404).json({ error: 'Unknown API route.' }));

// ======================= SPA fallback =======================
// Any page address without a file extension (/, /bookings, /events/7 ...)
// returns index.html; the browser-side router then shows the right screen.
// Missing files such as /js/nope.js still get a real 404.
const INDEX = path.join(__dirname, 'public', 'index.html');
app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(INDEX);
  }
  res.status(404).type('text').send('Not found');
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('TicketTide running at http://localhost:' + port));
