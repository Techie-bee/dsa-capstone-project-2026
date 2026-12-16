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
const mode = forced ?? 'hybrid';

// Routes the Build 1–5 backend implements (see docs/api-examples.md).
const HTTP_BACKED = new Set([
  'login', 'signup', 'me',
  'listEvents', 'getEvent', 'book', 'getBooking', 'pay', 'myBookings', 'scan',
  'organizerEvents', 'createEvent', 'updateEvent', 'addTicketTier', 'setPublished',
  'deleteEvent', 'refundPreview', 'cancel',
  'joinWaitlist', 'myWaitlist', 'acceptOffer', 'declineOffer', 'leaveWaitlist',
]);

const mockApi = createMockApi();
const httpApi = createHttpApi();

// Route each method to http or mock based on mode + HTTP_BACKED.
const raw = Object.fromEntries(
  [...new Set([...Object.keys(mockApi), ...Object.keys(httpApi)])].map((name) => {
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
if (mode !== 'mock' && HTTP_BACKED.has('createEvent')) {
  raw.createEvent = async ({ tiers = [], ...eventData }) => {
    const event = await httpApi.createEvent(eventData);
    for (const tier of tiers) {
      await httpApi.addTicketTier({ eventId: event.id, ...tier });
    }
    return httpApi.getEvent(event.id);
  };
}

if (mode !== 'mock' && HTTP_BACKED.has('updateEvent')) {
  raw.updateEvent = ({ id, ...eventData }) =>
    httpApi.updateEvent({ id, ...eventData });
}

if (mode !== 'mock' && HTTP_BACKED.has('book')) {
  raw.book = ({ tierId, quantity }) => httpApi.book({ tierId, quantity });
}

const check = (fn, schema) => async (...args) => schema.parse(await fn(...args));

export const api = {
  ...raw,
  me: async () => { const result = await raw.me(); const user = result?.user ?? result; return user ? userSchema.parse(user) : null; },
  login: async (credentials) => {
    const result = await raw.login(credentials);
    if (result?.token) localStorage.setItem('authToken', result.token);
    return userSchema.parse(result?.user ?? result);
  },
  signup: async (details) => {
    const result = await raw.signup(details);
    if (result?.token) localStorage.setItem('authToken', result.token);
    return userSchema.parse(result?.user ?? result);
  },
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