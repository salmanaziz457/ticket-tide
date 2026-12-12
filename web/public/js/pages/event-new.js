// Organizer/Admin: create an event
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';
import { navigate } from '../core/router.js';
import * as flash from '../core/flash.js';

export const title = 'Create event';

export default async function ({ view }) {
  const { venues } = await get('/venues');
  render(view, html`
    <div class="card narrow">
      <h1>Create event</h1>
      <form class="form" data-event-form>
        <label>Event name <input name="name" required maxlength="150"></label>
        <label>Description <textarea name="description" maxlength="500" rows="3"></textarea></label>
        <label>Date &amp; time <input type="datetime-local" name="date" required></label>
        <label>Venue
          <select name="venueId" required>
            ${venues.map((v) => html`
              <option value="${v.venueID}" ${v.SeatCount === 0 ? 'disabled' : ''}>
                ${v.venueName} (${v.SeatCount} seats${v.SeatCount === 0 ? ' — no seats yet' : ''})
              </option>`)}
          </select>
        </label>
        <div class="two">
          <label>Regular price (Rs) <input type="number" name="regularPrice" min="0" step="1" value="3000" required></label>
          <label>VIP price (Rs) <input type="number" name="vipPrice" min="0" step="1" value="5000" required></label>
        </div>
        <button class="btn">Create event</button>
      </form>
      <p class="muted small">Every seat of the venue is added to the event automatically with these prices.</p>
    </div>`);

  on(view, 'submit', '[data-event-form]', (e, form) =>
    run(() => post('/events', formData(form)), {
      form,
      then: ({ eventId }) => {
        flash.next('success', 'Event created.');
        navigate('/events/' + eventId);
      },
    }));
}
