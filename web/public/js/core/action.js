// Run a button/form action against the API:
//   await run(() => post('/bookings/5/pay', { method }), { form, success: 'Paid!', then: reload })
// - disables the form's buttons while it runs (no double submits)
// - shows the success or error message
// - on 401 (logged out) sends the user to the login page
import * as flash from './flash.js';
import { busy } from './dom.js';
import { sessionExpired } from './router.js';

export async function run(task, { form = null, success = null, then = null } = {}) {
  try {
    const result = await busy(form, task);
    if (success) flash.success(success);
    if (then) await then(result);
    return result;
  } catch (err) {
    if (err.status === 401) return sessionExpired();
    flash.error(err.message);
    return undefined;
  }
}
