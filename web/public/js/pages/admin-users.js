// Admin: users and roles
import { html, render } from '../core/html.js';
import { get, post } from '../core/api.js';
import { date, roleBadge } from '../core/format.js';
import { getUser } from '../core/session.js';
import { on, formData } from '../core/dom.js';
import { run } from '../core/action.js';

export const title = 'Users';
const ROLES = ['Customer', 'Organizer', 'Admin'];

export default async function ({ view }) {
  async function load() {
    const { users } = await get('/admin/users');
    const meId = getUser().id;
    render(view, html`
      <h1>Users</h1>
      <table class="table">
        <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead>
        <tbody>
          ${users.map((u) => html`
            <tr>
              <td>${u.userID}</td>
              <td>${u.FullName}</td>
              <td>${u.Email}</td>
              <td>${date(u.createdAt)}</td>
              <td>
                ${u.userID === meId
                  ? html`${roleBadge(u.Role)} <small class="muted">(you)</small>`
                  : html`
                    <form class="inline-form" data-role-form="${u.userID}">
                      <select name="role" aria-label="Role of ${u.FullName}">
                        ${ROLES.map((r) => html`<option ${r === u.Role ? 'selected' : ''}>${r}</option>`)}
                      </select>
                      <button class="btn small">Save</button>
                    </form>`}
              </td>
            </tr>`)}
        </tbody>
      </table>

      <div class="card narrow">
        <h2>Add user</h2>
        <form class="form" data-user-form>
          <label>Full name <input name="fullName" required></label>
          <label>Email <input type="email" name="email" required></label>
          <label>Password <input type="password" name="password" required minlength="6" autocomplete="new-password"></label>
          <label>Role <select name="role">${ROLES.map((r) => html`<option>${r}</option>`)}</select></label>
          <button class="btn">Create user</button>
        </form>
      </div>`);
  }

  on(view, 'submit', '[data-role-form]', (e, form) =>
    run(() => post('/admin/users/' + form.dataset.roleForm + '/role', formData(form)), {
      form, success: 'Role updated. The user gets the new rights on next login.', then: load,
    }));

  on(view, 'submit', '[data-user-form]', (e, form) =>
    run(() => post('/admin/users', formData(form)), { form, success: 'User created.', then: load }));

  await load();
}
