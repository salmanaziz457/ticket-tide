// Shared screens: loading, not found, access denied, error
import { html } from './html.js';

export const loading = () => html`<p class="muted">Loading…</p>`;

const box = (heading, text) => html`
  <div class="card center">
    <h1>${heading}</h1>
    <p>${text}</p>
    <a class="btn" href="/">Back to events</a>
  </div>`;

export const notFound = () => box('Not found', 'This page does not exist.');
export const accessDenied = (role) => box('Access denied', 'Your role (' + role + ') is not allowed to open this page.');
export const errorView = (err) => box(err.status === 404 ? 'Not found' : 'Something went wrong', err.message);
