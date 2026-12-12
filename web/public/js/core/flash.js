// Success / error messages shown above the page.
import { html, render } from './html.js';

let queued = null;
const box = () => document.getElementById('flash');

export function show(type, text) {
  render(box(), html`<div class="flash ${type}" role="${type === 'error' ? 'alert' : 'status'}">${text}</div>`);
}
export const success = (text) => show('success', text);
export const error = (text) => show('error', text);

// Keep a message for the next screen (after navigate())
export function next(type, text) {
  queued = { type, text };
}

// Called by the router on every screen change
export function onRouteChange() {
  render(box(), '');
  if (queued) {
    show(queued.type, queued.text);
    queued = null;
  }
}
