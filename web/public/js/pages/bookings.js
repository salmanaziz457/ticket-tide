// Customer: my bookings + waitlists
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { money, date, statusBadge } from '../core/format.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';

export const title = 'My bookings';

const isOpen = (b) => b.BookingStatus === 'Pending' || b.BookingStatus === 'Confirmed';

export default async function ({ view }) {
  async function load() {
    const { bookings, waitlists } = await get('/my/bookings');
    render(view, html`
      <h1>My bookings</h1>
      ${bookings.length ? html`
        <table class="table">
          <thead><tr><th>#</th><th>Event</th><th>Seats</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${bookings.map((b) => html`
              <tr>
                <td>${b.BookingID}</td>
                <td><a href="/events/${b.EventID}">${b.EventName}</a><br><small class="muted">${date(b.EventDate)}</small></td>
                <td>${b.Seats || '-'}</td>
                <td>${money(b.TotalAmount)}${b.PaidAmount > 0 ? html`<br><small class="muted">paid ${money(b.PaidAmount)}</small>` : ''}</td>
                <td>${statusBadge(b.BookingStatus)}</td>
                <td class="actions">
                  ${b.BookingStatus === 'Pending' ? html`
                    <form class="inline-form" data-pay="${b.BookingID}">
                      <select name="method" aria-label="Payment method">
                        <option>Card</option><option>Mobile Wallet</option><option>Bank Transfer</option><option>Cash</option>
                      </select>
                      <button class="btn small">Pay</button>
                    </form>` : ''}
                  ${isOpen(b) ? html`<button type="button" class="btn small danger" data-cancel="${b.BookingID}">Cancel</button>` : ''}
                </td>
              </tr>`)}
          </tbody>
        </table>
        <p class="muted small">Payments are simulated for this project — no real money is charged.</p>`
      : html`<p class="muted">No bookings yet. <a href="/">Browse events</a>.</p>`}

      ${waitlists.length ? html`
        <h2>My waitlists</h2>
        <table class="table">
          <thead><tr><th>Event</th><th>Position</th><th>Status</th><th>Joined</th></tr></thead>
          <tbody>
            ${waitlists.map((w) => html`
              <tr>
                <td><a href="/events/${w.EventID}">${w.EventName}</a></td>
                <td>${w.QueuePosition}</td>
                <td>${statusBadge(w.Waitlist_Status)}
                  ${w.Waitlist_Status === 'Offered' ? html` — a seat is free, <a href="/events/${w.EventID}">book it now</a>` : ''}</td>
                <td>${date(w.JoinedAt)}</td>
              </tr>`)}
          </tbody>
        </table>` : ''}`);
  }

  on(view, 'submit', '[data-pay]', (e, form) =>
    run(() => post('/bookings/' + form.dataset.pay + '/pay', formData(form)), {
      form, success: 'Payment successful. Your booking is confirmed.', then: load,
    }));

  on(view, 'click', '[data-cancel]', (e, btn) => {
    if (!confirm('Cancel booking #' + btn.dataset.cancel + '?')) return;
    run(() => post('/bookings/' + btn.dataset.cancel + '/cancel'), {
      success: 'Booking cancelled. If you had paid, a refund request was created.', then: load,
    });
  });

  await load();
}
