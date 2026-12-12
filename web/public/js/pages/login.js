// Login
import { html, render } from '../core/html.js';
import { post } from '../core/api.js';
import { setUser } from '../core/session.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';
import { navigate } from '../core/router.js';
import * as flash from '../core/flash.js';

export const title = 'Log in';

// only allow redirects inside this site
const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

export default function ({ view, query }) {
  render(view, html`
    <div class="card narrow">
      <h1>Log in</h1>
      <form class="form" data-login-form>
        <label>Email <input type="email" name="email" required autocomplete="username"></label>
        <label>Password <input type="password" name="password" required autocomplete="current-password"></label>
        <button class="btn">Log in</button>
      </form>
      <p class="muted">No account? <a href="/register">Register</a></p>
    </div>`);

  on(view, 'submit', '[data-login-form]', (e, form) =>
    run(() => post('/login', formData(form)), {
      form,
      then: ({ user }) => {
        setUser(user);
        flash.next('success', 'Welcome, ' + user.name + '!');
        navigate(safeNext(query.get('next')), { replace: true });
      },
    }));
}
