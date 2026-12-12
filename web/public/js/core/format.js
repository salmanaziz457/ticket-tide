import { html } from './html.js';

export const money = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-PK');

// SQL datetime2 values arrive as UTC ISO strings; show them as stored
export const date = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) : '';

export const statusBadge = (s) =>
  html`<span class="badge status-${String(s || '').toLowerCase()}">${s}</span>`;

export const roleBadge = (r) =>
  html`<span class="badge role-${String(r || '').toLowerCase()}">${r}</span>`;
