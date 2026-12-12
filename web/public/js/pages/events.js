// Home: upcoming events
import { html, render } from '../core/html.js';
import { get } from '../core/api.js';
import { money, date } from '../core/format.js';

export const title = 'Upcoming events';

export default async function ({ view }) {
  const { events } = await get('/events');
  render(view, html`
    <h1>Upcoming events</h1>
    ${events.length ? '' : html`<p class="muted">No upcoming events right now.</p>`}
    <div class="grid">
      ${events.map((e) => html`
        <a class="card event" href="/events/${e.EventID}">
          <div class="date">${date(e.EventDate)}</div>
          <h2>${e.EventName}</h2>
          <p class="muted">${e.VenueName} · ${e.VenueAddress}</p>
          <p>${e.Description}</p>
          <div class="row-between">
            <span>${e.MinPrice != null ? 'from ' + money(e.MinPrice) : ''}</span>
            ${e.AvailableSeats > 0
              ? html`<span class="badge ok">${e.AvailableSeats} seats left</span>`
              : html`<span class="badge bad">Sold out</span>`}
          </div>
        </a>`)}
    </div>`);
}
