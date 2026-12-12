// Admin: venues and seat rows
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';

export const title = 'Venues';

export default async function ({ view }) {
  async function load() {
    const { venues } = await get('/venues');
    venues.sort((a, b) => a.venueID - b.venueID);
    render(view, html`
      <h1>Venues</h1>
      <table class="table">
        <thead><tr><th>ID</th><th>Venue</th><th>Address</th><th>Seats / Capacity</th><th>Add a seat row</th></tr></thead>
        <tbody>
          ${venues.map((v) => html`
            <tr>
              <td>${v.venueID}</td>
              <td>${v.venueName}</td>
              <td>${v.address}</td>
              <td>${v.SeatCount} / ${v.capacity}</td>
              <td>
                <form class="inline-form" data-seats-form="${v.venueID}">
                  <input name="row" placeholder="Row" maxlength="10" size="3" required aria-label="Row label">
                  <input type="number" name="count" placeholder="Seats" min="1" max="100" style="width:70px" required aria-label="Number of seats">
                  <select name="type" aria-label="Seat type"><option>Regular</option><option>VIP</option></select>
                  <button class="btn small">Add</button>
                </form>
              </td>
            </tr>`)}
        </tbody>
      </table>
      <p class="muted small">Seats added to a venue are used by events created after that.</p>

      <div class="card narrow">
        <h2>Add venue</h2>
        <form class="form" data-venue-form>
          <label>Name <input name="name" required maxlength="150"></label>
          <label>Address <input name="address" required maxlength="250"></label>
          <label>Capacity <input type="number" name="capacity" min="1" required></label>
          <button class="btn">Add venue</button>
        </form>
      </div>`);
  }

  on(view, 'submit', '[data-seats-form]', (e, form) =>
    run(() => post('/admin/venues/' + form.dataset.seatsForm + '/seats', formData(form)), {
      form, success: 'Seats added.', then: load,
    }));

  on(view, 'submit', '[data-venue-form]', (e, form) =>
    run(() => post('/admin/venues', formData(form)), {
      form, success: 'Venue added. Now add seat rows to it.', then: load,
    }));

  await load();
}
