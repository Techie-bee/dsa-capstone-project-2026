const fmt = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' });
export const formatNaira = (kobo) => fmt.format(kobo / 100);

const dateFmt = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
export const formatDate = (iso) => dateFmt.format(new Date(iso));

// Turns what a person types ("5000", "5,000.50") into whole kobo with no floating-point maths. Returns null if invalid.
export function nairaToKobo(text) {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(text).replace(/[,\s\u20A6]/g, ''));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}
// The reverse, for filling the edit form.
export const koboToNairaText = (kobo) => (kobo % 100 === 0 ? String(kobo / 100) : (kobo / 100).toFixed(2));
