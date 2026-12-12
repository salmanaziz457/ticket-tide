// Small DOM helpers for page modules.

// Event delegation on the page's own view element:
//   on(view, 'submit', '.pay-form', (e, form) => ...)
// The view is thrown away when the user leaves the page, so these
// listeners are removed automatically - no leaks between screens.
export function on(root, type, selector, handler) {
  root.addEventListener(type, (e) => {
    const el = e.target.closest(selector);
    if (!el || !root.contains(el)) return;
    if (type === 'submit') e.preventDefault();
    handler(e, el);
  });
}

export const formData = (form) => Object.fromEntries(new FormData(form));

// Disable a form's buttons while a request runs (prevents double submit)
export async function busy(form, task) {
  const buttons = form ? [...form.querySelectorAll('button')] : [];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    return await task();
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}
