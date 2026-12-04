import { createMockApi } from './mock.js';
import { createHttpApi } from './http.js';
import { bookingSchema, eventSchema, userSchema } from './schemas.js';
import { z } from 'zod';

// VITE_API_MODE=mock (default) | http. Build 6 = mock, Build 7 = http.
const mode = import.meta.env?.VITE_API_MODE ?? 'mock';
const raw = mode === 'http' ? createHttpApi() : createMockApi();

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
  // Cities come from the events themselves, so this works with the real API too (if events carry a city).
  listCities: async () => [...new Set((await raw.listEvents({})).map((e) => e.city).filter(Boolean))].sort(),
};
export const apiMode = mode;
