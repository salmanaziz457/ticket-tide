// Admin: revenue, bookings and payments
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { money, date, statusBadge } from '../core/format.js';
import { can } from '../core/session.js';
import { on } from '../core/dom.js';
import { run } from '../core/action.js';

export const title = 'Reports';

const isOpen = (b) => b.BookingStatus === 'Pending' || b.BookingStatus === 'Confirmed';

export default async function ({ view }) {
  async function load() {
    const { revenue, bookings, payments } = await get('/admin/reports');
    const total = revenue.reduce((s, r) => s + Number(r.TotalRevenue), 0);

    render(view, html`
      <h1>Reports</h1>
      <div class="stats">
        <div class="card stat"><div class="muted">Total revenue</div><b>${money(total)}</b></div>
        <div class="card stat"><div class="muted">Events</div><b>${revenue.length}</b></div>
        <div class="card stat"><div class="muted">Bookings</div><b>${bookings.length}</b></div>
        <div class="card stat"><div class="muted">Payments</div><b>${payments.length}</b></div>
      </div>

      <h2>Revenue by event</h2>
      <table class="table">
        <thead><tr><th>Event</th><th>Organizer</th><th>Date</th><th>Status</th><th>Seats sold</th><th>Revenue</th></tr></thead>
        <tbody>
          ${revenue.map((e) => html`
            <tr>
              <td><a href="/events/${e.EventID}">${e.EventName}</a></td>
              <td>${e.OrganizerName}</td>
              <td>${date(e.EventDate)}</td>
              <td>${statusBadge(e.EventStatus)}</td>
              <td>${e.SeatsSold} / ${e.TotalSeats}</td>
              <td>${money(e.TotalRevenue)}</td>
            </tr>`)}
        </tbody>
      </table>

      <h2>All bookings</h2>
      <table class="table">
        <thead><tr><th>#</th><th>Customer</th><th>Event</th><th>Seats</th><th>Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${bookings.map((b) => html`
            <tr>
              <td>${b.BookingID}</td>
              <td>${b.CustomerName}</td>
              <td>${b.EventName}</td>
              <td>${b.Seats || '-'}</td>
              <td>${money(b.TotalAmount)}</td>
              <td>${statusBadge(b.BookingStatus)}</td>
              <td>${can('booking.cancel.any') && isOpen(b)
                ? html`<button type="button" class="btn small danger" data-cancel="${b.BookingID}">Cancel</button>` : ''}</td>
            </tr>`)}
        </tbody>
      </table>

      <h2>Payments</h2>
      <table class="table">
        <thead><tr><th>#</th><th>Booking</th><th>Customer</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
        <tbody>
          ${payments.map((p) => html`
            <tr>
              <td>${p.PaymentID}</td>
              <td>#${p.BookingID}</td>
              <td>${p.CustomerName}</td>
              <td>${money(p.Amount)}</td>
              <td>${p.PaymentMethod}</td>
              <td>${statusBadge(p.PaymentStatus)}</td>
              <td>${date(p.PaymentDate)}</td>
            </tr>`)}
        </tbody>
      </table>`);
  }

  on(view, 'click', '[data-cancel]', (e, btn) => {
    if (!confirm('Cancel booking #' + btn.dataset.cancel + '?')) return;
    run(() => post('/bookings/' + btn.dataset.cancel + '/cancel'), { success: 'Booking cancelled.', then: load });
  });

  await load();
}
