// App entry point: who is logged in? -> draw nav -> show the current screen
import { loadUser } from './core/session.js';
import { startNav } from './nav.js';
import { startRouter } from './core/router.js';

startNav();
await loadUser();
startRouter();
