// All screens of the app.
//   path       URL pattern (:name = parameter)
//   page       lazy import: the page's code is downloaded the first time it is opened
//   login      must be logged in
//   perm       needs one of these permissions (RBAC)
//   guestOnly  only for logged-out users
// The server checks the same permissions again on every API call.
export const routes = [
  { path: '/',              page: () => import('./pages/events.js') },
  { path: '/events/new',    page: () => import('./pages/event-new.js'),     perm: 'event.create' },
  { path: '/events/:id',    page: () => import('./pages/event.js') },
  { path: '/login',         page: () => import('./pages/login.js'),         guestOnly: true },
  { path: '/register',      page: () => import('./pages/register.js'),      guestOnly: true },
  { path: '/bookings',      page: () => import('./pages/bookings.js'),      perm: 'booking.create' },
  { path: '/organizer',     page: () => import('./pages/organizer.js'),     perm: 'report.view.own' },
  { path: '/admin/users',   page: () => import('./pages/admin-users.js'),   perm: 'user.manage' },
  { path: '/admin/venues',  page: () => import('./pages/admin-venues.js'),  perm: 'venue.manage' },
  { path: '/admin/refunds', page: () => import('./pages/admin-refunds.js'), perm: 'refund.process' },
  { path: '/admin/reports', page: () => import('./pages/admin-reports.js'), perm: 'report.view.all' },
  { path: '/roles',         page: () => import('./pages/roles.js'),         login: true },
];
