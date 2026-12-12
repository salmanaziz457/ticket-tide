// Roles & permissions matrix, read live from the database
import { html, render } from '../core/html.js';
import { get } from '../core/api.js';
import { getUser } from '../core/session.js';

export const title = 'Roles & permissions';
const ROLES = ['Customer', 'Organizer', 'Admin'];

export default async function ({ view }) {
  const { rows } = await get('/roles');
  const mine = getUser().role;
  const perms = {};
  for (const r of rows) {
    perms[r.PermissionCode] = perms[r.PermissionCode] || { description: r.Description, roles: [] };
    perms[r.PermissionCode].roles.push(r.RoleName);
  }

  render(view, html`
    <h1>Roles &amp; permissions</h1>
    <p class="muted">This matrix is read live from the <code>Roles</code>, <code>Permissions</code> and
      <code>RolePermissions</code> tables. Every stored procedure checks it with <code>dbo.fn_UserHasPermission</code>.</p>
    <table class="table matrix">
      <thead><tr><th>Permission</th><th>Meaning</th>
        ${ROLES.map((r) => html`<th class="${r === mine ? 'mine' : ''}">${r}</th>`)}</tr></thead>
      <tbody>
        ${Object.keys(perms).map((code) => html`
          <tr>
            <td><code>${code}</code></td>
            <td>${perms[code].description}</td>
            ${ROLES.map((r) => html`<td class="c ${r === mine ? 'mine' : ''}">${perms[code].roles.includes(r) ? '✔' : ''}</td>`)}
          </tr>`)}
      </tbody>
    </table>`);
}
