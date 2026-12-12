// Client-side router using the History API (clean URLs like /events/7).
//
// Each page module looks like:
//   export const title = 'My bookings';
//   export default async function ({ view, params, query }) { ... return cleanupFn? }
//
// Every screen gets a brand-new <section> element ("view"). Listeners added
// to it disappear when the user leaves, and an optional cleanup function
// returned by the page is called too.
import { routes } from '../routes.js';
import { render } from './html.js';
import { getUser, canAny, setUser } from './session.js';
import * as flash from './flash.js';
import * as views from './views.js';

// '/events/:id' -> { regex: /^\/events\/([^/]+)$/, keys: ['id'] }
const compiled = routes.map((route) => {
  const keys = [];
  const pattern = route.path.replace(/:(\w+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  return { ...route, regex: new RegExp('^' + pattern + '/?$'), keys };
});

function match(pathname) {
  for (const route of compiled) {
    const m = route.regex.exec(pathname);
    if (m) {
      const params = {};
      route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { route, params };
    }
  }
  return null;
}

let cleanup = null;
let navCounter = 0; // ignore slow pages the user already left

export function setTitle(text) {
  document.title = (text ? text + ' · ' : '') + 'TicketTide';
}

export function navigate(to, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', to);
  else if (to !== location.pathname + location.search) history.pushState(null, '', to);
  return renderCurrent();
}

const currentPath = () => location.pathname + location.search;

// Session expired (API answered 401) -> back to login
export function sessionExpired() {
  setUser(null);
  flash.next('error', 'Please log in again.');
  return navigate('/login?next=' + encodeURIComponent(currentPath()), { replace: true });
}

async function renderCurrent() {
  const id = ++navCounter;
  const url = new URL(location.href);

  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  flash.onRouteChange();
  window.dispatchEvent(new CustomEvent('tt:route', { detail: url.pathname }));

  const view = document.createElement('section');
  view.className = 'view';
  document.getElementById('outlet').replaceChildren(view);
  window.scrollTo(0, 0);

  const found = match(url.pathname);
  const user = getUser();

  // ----- guards -----
  if (!found) {
    setTitle('Not found');
    return render(view, views.notFound());
  }
  const { route, params } = found;
  if (route.guestOnly && user) return navigate('/', { replace: true });
  if ((route.login || route.perm) && !user) {
    flash.next('error', 'Please log in first.');
    return navigate('/login?next=' + encodeURIComponent(currentPath()), { replace: true });
  }
  if (route.perm && !canAny(route.perm)) {
    setTitle('Access denied');
    return render(view, views.accessDenied(user.role));
  }

  // ----- load and show the page -----
  render(view, views.loading());
  try {
    const mod = await route.page();
    if (id !== navCounter) return;
    setTitle(mod.title);
    const result = await mod.default({ view, params, query: url.searchParams });
    if (id !== navCounter) {
      if (typeof result === 'function') result();
      return;
    }
    cleanup = typeof result === 'function' ? result : null;
    focusHeading(view);
  } catch (err) {
    if (id !== navCounter) return;
    if (err.status === 401) return sessionExpired();
    console.error(err);
    setTitle('Error');
    render(view, views.errorView(err));
  }
}

// Accessibility: move focus to the new page's heading
function focusHeading(view) {
  const h1 = view.querySelector('h1');
  if (!h1) return;
  h1.setAttribute('tabindex', '-1');
  h1.focus({ preventScroll: true });
}

export function startRouter() {
  // Intercept clicks on internal links instead of reloading the page
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return;
    if (a.getAttribute('href').startsWith('#') || a.pathname.startsWith('/api/')) return;
    e.preventDefault();
    navigate(a.pathname + a.search);
  });
  window.addEventListener('popstate', renderCurrent); // back / forward buttons
  return renderCurrent();
}
