// Organizer: own events with sales
import { html, render } from '../core/html.js';
import { get } from '../core/api.js';
import { money, date, statusBadge } from '../core/format.js';
import { can } from '../core/session.js';

export const title = 'My events';

export default async function ({ view }) {
  const { events } = await get('/organizer/events');
  render(view, html`
    <div class="row-between">
      <h1>My events</h1>
      ${can('event.create') ? html`<a class="btn" href="/events/new">+ New event</a>` : ''}
    </div>
    ${events.length ? html`
      <table class="table">
        <thead><tr><th>Event</th><th>Date</th><th>Status</th><th>Seats sold</th><th>Bookings</th><th>Revenue</th></tr></thead>
        <tbody>
          ${events.map((e) => html`
            <tr>
              <td><a href="/events/${e.EventID}">${e.EventName}</a></td>
              <td>${date(e.EventDate)}</td>
              <td>${statusBadge(e.EventStatus)}</td>
              <td>${e.SeatsSold} / ${e.TotalSeats}</td>
              <td>${e.TotalBookings}</td>
              <td>${money(e.TotalRevenue)}</td>
            </tr>`)}
        </tbody>
      </table>`
    : html`<p class="muted">You have not created any events yet.</p>`}`);
}
