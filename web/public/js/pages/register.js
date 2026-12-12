// Registration (Customer or Organizer; admins are created by admins)
import { html, render } from '../core/html.js';
import { post } from '../core/api.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';
import { navigate } from '../core/router.js';
import * as flash from '../core/flash.js';

export const title = 'Register';

export default function ({ view }) {
  render(view, html`
    <div class="card narrow">
      <h1>Create account</h1>
      <form class="form" data-register-form>
        <label>Full name <input name="fullName" required maxlength="100" autocomplete="name"></label>
        <label>Email <input type="email" name="email" required maxlength="150" autocomplete="email"></label>
        <label>Password <input type="password" name="password" required minlength="6" autocomplete="new-password"></label>
        <label>I want to
          <select name="role">
            <option value="Customer">Buy tickets (Customer)</option>
            <option value="Organizer">Organize events (Organizer)</option>
          </select>
        </label>
        <button class="btn">Register</button>
      </form>
      <p class="muted">Admin accounts can only be created by an admin.</p>
    </div>`);

  on(view, 'submit', '[data-register-form]', (e, form) =>
    run(() => post('/register', formData(form)), {
      form,
      then: () => {
        flash.next('success', 'Account created. You can log in now.');
        navigate('/login');
      },
    }));
}
