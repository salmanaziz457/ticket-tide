// Safe HTML templates.
// html`<p>${value}</p>` escapes every ${value}, so text coming from the
// database can never inject tags or scripts. Nested html`` results and
// arrays of them are inserted as-is.
class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

function toHtml(v) {
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(toHtml).join('');
  if (v === null || v === undefined || v === false) return '';
  return escape(v);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += toHtml(values[i]);
  });
  return new SafeHtml(out);
}

// Put a template into an element
export function render(el, template) {
  el.innerHTML = toHtml(template);
}
