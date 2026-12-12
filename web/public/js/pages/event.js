// Event details: seat map, booking, waitlist, status change
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { money, date, statusBadge } from '../core/format.js';
import { getUser, can } from '../core/session.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';
import { navigate, setTitle } from '../core/router.js';
import * as flash from '../core/flash.js';

export const title = 'Event';

export default async function ({ view, params }) {
  const id = parseInt(params.id, 10);

  async function load() {
    const { event, seats, open } = await get('/events/' + id);
    const user = getUser();
    setTitle(event.EventName);

    const rows = {};
    for (const s of seats) (rows[s.RowLabel] = rows[s.RowLabel] || []).push(s);

    const isOwner = user && user.id === event.OrganizerID;
    const canManage = event.EventStatus !== 'Cancelled' &&
      ((isOwner && can('event.manage.own')) || can('event.manage.any'));
    const canBook = open && can('booking.create');
    const next = encodeURIComponent(location.pathname);

    let note = '';
    if (!open) note = html`<p class="muted">This event is not open for booking.</p>`;
    else if (!user) note = html`<p><a href="/login?next=${next}">Log in</a> as a customer to book seats.</p>`;
    else if (!can('booking.create')) note = html`<p class="muted">Your role (${user.role}) cannot book tickets.</p>`;
    else if (event.AvailableSeats === 0 && can('waitlist.join'))
      note = html`<p>Sold out. Join the waitlist and we will offer you a seat if one is freed.</p>
                  <button type="button" class="btn" data-waitlist>Join waitlist</button>`;

    render(view, html`
      <div class="card">
        <div class="row-between">
          <h1>${event.EventName}</h1>
          ${statusBadge(event.EventStatus)}
        </div>
        <p>${event.Description}</p>
        <p class="muted">
          📅 ${date(event.EventDate)} &nbsp; 📍 ${event.VenueName}, ${event.VenueAddress}
          &nbsp; 👤 Organized by ${event.OrganizerName}
        </p>
        ${canManage ? html`
          <form class="inline-form" data-status-form>
            <label>Change status
              <select name="status">
                ${['Upcoming', 'Ongoing', 'Completed', 'Cancelled'].map((s) =>
                  html`<option ${s === event.EventStatus ? 'selected' : ''}>${s}</option>`)}
              </select>
            </label>
            <button class="btn small">Save</button>
          </form>` : ''}
      </div>

      <div class="card">
        <h2>Seats</h2>
        <div class="legend">
          <span class="seat available">A1</span> Available
          <span class="seat available vip">A1</span> VIP
          <span class="seat taken">A1</span> Taken
        </div>
        <form data-book-form>
          <div class="stage">STAGE</div>
          ${Object.keys(rows).map((r) => html`
            <div class="seat-row">
              <span class="row-label">${r}</span>
              ${rows[r].map((s) => {
                const free = s.SaleStatus === 'Available';
                return html`
                  <label class="seat ${free ? 'available' : 'taken'} ${s.SeatType === 'VIP' ? 'vip' : ''}"
                         title="${s.SeatType} · ${money(s.Price)}">
                    ${free && canBook
                      ? html`<input type="checkbox" name="seats" value="${s.EventSeatID}" data-price="${s.Price}"
                                    aria-label="Seat ${r}${s.SeatNumber}, ${s.SeatType}, ${money(s.Price)}">`
                      : ''}
                    ${r}${s.SeatNumber}
                  </label>`;
              })}
            </div>`)}
          ${seats.length ? '' : html`<p class="muted">No seats set up for this event.</p>`}
          ${canBook && event.AvailableSeats > 0 ? html`
            <div class="row-between booking-bar">
              <span>Selected: <b data-count>0</b> seat(s) · Total <b data-total>Rs 0</b></span>
              <button class="btn">Book selected seats</button>
            </div>` : ''}
        </form>
        ${note}
      </div>`);
  }

  // live seat selection summary
  on(view, 'change', '[data-book-form]', (e, form) => {
    const boxes = [...form.querySelectorAll('input[name=seats]')];
    boxes.forEach((b) => b.parentElement.classList.toggle('picked', b.checked));
    const picked = boxes.filter((b) => b.checked);
    form.querySelector('[data-count]').textContent = picked.length;
    form.querySelector('[data-total]').textContent =
      money(picked.reduce((sum, b) => sum + Number(b.dataset.price), 0));
  });

  on(view, 'submit', '[data-book-form]', async (e, form) => {
    const seats = [...form.querySelectorAll('input[name=seats]:checked')].map((b) => Number(b.value));
    if (!seats.length) return flash.error('Please select at least one seat.');
    const result = await run(() => post('/events/' + id + '/book', { seats }), {
      form,
      then: (r) => {
        flash.next('success', 'Seats held! Booking #' + r.bookingId + ' — please pay to confirm.');
        navigate('/bookings');
      },
    });
    if (result === undefined) load(); // booking failed: refresh the seat map
  });

  on(view, 'click', '[data-waitlist]', () =>
    run(() => post('/events/' + id + '/waitlist'), {
      then: () => {
        flash.next('success', 'You joined the waitlist.');
        navigate('/bookings');
      },
    }));

  on(view, 'submit', '[data-status-form]', (e, form) => {
    const { status } = formData(form);
    if (status === 'Cancelled' &&
        !confirm('Cancel this event? All bookings will be cancelled and refunds created.')) return;
    run(() => post('/events/' + id + '/status', { status }), {
      form, success: 'Event status changed to ' + status + '.', then: load,
    });
  });

  await load();
}
