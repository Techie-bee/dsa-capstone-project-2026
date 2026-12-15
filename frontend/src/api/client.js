import { createMockApi } from './mock.js';
import { createHttpApi } from './http.js';
import { bookingSchema, eventSchema, userSchema } from './schemas.js';
import { z } from 'zod';

// ─────────────────────────────────────────────────────────────────────────────
// API mode
//   unset / 'hybrid' → real backend for Build 1–5 routes, mock for Build 7–9
//   'http'           → everything through the real API (use once Build 7+ exists)
//   'mock'           → everything from mock.js (Build 6 behavior)
// ─────────────────────────────────────────────────────────────────────────────
const forced = import.meta.env?.VITE_API_MODE;
const mode = forced ?? 'mock';

// Routes the Build 1–5 backend implements (see docs/api-examples.md).
const HTTP_BACKED = new Set([
  'listEvents', 'getEvent', 'book', 'getBooking', 'pay',
  'myBookings', 'refundPreview', 'cancel',
  'joinWaitlist', 'myWaitlist', 'acceptOffer', 'declineOffer',
]);

const mockApi = createMockApi();
const httpApi = createHttpApi();

// Route each method to http or mock based on mode + HTTP_BACKED.
const raw = Object.fromEntries(
  Object.keys(mockApi).map((name) => {
    const useHttp =
      mode === 'http' ? true :
      mode === 'mock' ? false :
      HTTP_BACKED.has(name);

    const impl = useHttp ? httpApi[name] : mockApi[name];
    const fn = impl ?? mockApi[name];
    return [name, (...args) => fn(...args)];
  })
);

// ── Adapters: translate mock-shaped args → backend-shaped args ───────────────
if (mode !== 'mock' && HTTP_BACKED.has('pay')) {
  raw.pay = ({ bookingId, card, paymentToken } = {}) => {
    const digits = String(card?.number ?? '').replace(/\s+/g, '');
    const token =
      paymentToken ??
      card?.token ??
      (digits.endsWith('0002') ? 'tok_declined' : 'tok_success');
    return httpApi.pay({ bookingId, paymentToken: token });
  };
}
if (mode !== 'mock' && HTTP_BACKED.has('book')) {
  raw.book = ({ tierId, quantity }) => httpApi.book({ tierId, quantity });
}

const check = (fn, schema) => async (...args) => schema.parse(await fn(...args));

export const api = {
  ...raw,
  me: async () => { const u = await raw.me(); return u ? userSchema.parse(u) : null; },
  login: check(raw.login, userSchema),
  signup: check(raw.signup, userSchema),
  listEvents: check(raw.listEvents, z.array(eventSchema)),
  getEvent: check(raw.getEvent, eventSchema),
  book: check(raw.book, bookingSchema),
  getBooking: check(raw.getBooking, bookingSchema),
  pay: check(raw.pay, bookingSchema),
  myBookings: check(raw.myBookings, z.array(bookingSchema)),
  acceptOffer: check(raw.acceptOffer, bookingSchema),
  listCities: async () => [...new Set((await raw.listEvents({})).map((e) => e.city).filter(Boolean))].sort(),
};

export const apiMode = mode;