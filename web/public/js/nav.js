// Top navigation bar. Links are shown only if the user's role allows them.
import { html, render } from './core/html.js';
import { roleBadge } from './core/format.js';
import { getUser, can, setUser } from './core/session.js';
import { post } from './core/api.js';
import { navigate } from './core/router.js';
import * as flash from './core/flash.js';

const LINKS = [
  { href: '/',              label: 'Events' },
  { href: '/bookings',      label: 'My bookings', perm: 'booking.create' },
  { href: '/organizer',     label: 'My events',   perm: 'report.view.own' },
  { href: '/events/new',    label: '+ New event', perm: 'event.create' },
  { href: '/admin/users',   label: 'Users',       perm: 'user.manage' },
  { href: '/admin/venues',  label: 'Venues',      perm: 'venue.manage' },
  { href: '/admin/refunds', label: 'Refunds',     perm: 'refund.process' },
  { href: '/admin/reports', label: 'Reports',     perm: 'report.view.all' },
];

const bar = () => document.getElementById('topbar');

function draw() {
  const user = getUser();
  render(bar(), html`
    <div class="wrap nav">
      <a class="brand" href="/">🎟 TicketTide</a>
      <nav aria-label="Main">
        ${LINKS.filter((l) => !l.perm || can(l.perm)).map((l) => html`<a href="${l.href}">${l.label}</a>`)}
      </nav>
      <div class="who">
        ${user
          ? html`<a href="/roles" title="See what your role can do">${user.name} ${roleBadge(user.role)}</a>
                 <button type="button" class="link" data-logout>Log out</button>`
          : html`<a href="/login">Log in</a> <a class="btn small" href="/register">Register</a>`}
      </div>
    </div>`);
  markActive(location.pathname);
}

function markActive(pathname) {
  bar().querySelectorAll('nav a').forEach((a) => {
    const href = a.getAttribute('href');
    const active = href === '/' ? pathname === '/' : pathname === href;
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

export function startNav() {
  window.addEventListener('tt:session', draw);
  window.addEventListener('tt:route', (e) => markActive(e.detail));
  bar().addEventListener('click', async (e) => {
    if (!e.target.closest('[data-logout]')) return;
    try { await post('/logout'); } catch { /* already logged out */ }
    setUser(null);
    flash.next('success', 'You are logged out.');
    navigate('/');
  });
  draw();
}
