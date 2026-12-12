// Admin: approve / reject refunds
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { money, date, statusBadge } from '../core/format.js';
import { on } from '../core/dom.js';
import { run } from '../core/action.js';

export const title = 'Refunds';

export default async function ({ view }) {
  async function load() {
    const { refunds } = await get('/admin/refunds');
    render(view, html`
      <h1>Refunds</h1>
      ${refunds.length ? html`
        <table class="table">
          <thead><tr><th>#</th><th>Booking</th><th>Customer</th><th>Paid</th><th>Refund</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${refunds.map((r) => html`
              <tr>
                <td>${r.RefundID}</td>
                <td>#${r.BookingID}</td>
                <td>${r.CustomerName}<br><small class="muted">${r.Email}</small></td>
                <td>${money(r.PaymentAmount)}</td>
                <td>${money(r.RefundAmount)}</td>
                <td>${statusBadge(r.RefundStatus)}</td>
                <td>
                  ${r.RefundStatus === 'Pending' ? html`
                    <button type="button" class="btn small" data-refund="${r.RefundID}" data-approve="1">Approve</button>
                    <button type="button" class="btn small danger" data-refund="${r.RefundID}" data-approve="0">Reject</button>`
                  : html`<small class="muted">${date(r.RefundDate)}</small>`}
                </td>
              </tr>`)}
          </tbody>
        </table>`
      : html`<p class="muted">No refund requests.</p>`}`);
  }

  on(view, 'click', '[data-refund]', (e, btn) => {
    const approve = btn.dataset.approve === '1';
    run(() => post('/admin/refunds/' + btn.dataset.refund, { approve }), {
      success: approve ? 'Refund approved.' : 'Refund rejected.', then: load,
    });
  });

  await load();
}
