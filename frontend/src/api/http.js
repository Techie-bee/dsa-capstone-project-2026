import { ApiError } from './errors.js';

const BASE = ''; // same origin: Vite proxies /api to http://localhost:3000 in dev

export const ROUTES = {
  me: () => ['GET', '/api/auth/me'],
  login: (b) => ['POST', '/api/auth/login', b],
  signup: (b) => ['POST', '/api/auth/signup', b],
  logout: () => ['POST', '/api/auth/logout'],
  listEvents: ({ q, category, city, sort } = {}) => ['GET', `/api/events?${new URLSearchParams(Object.entries({ q, category, city, sort }).filter(([, v]) => v))}`],
  getEvent: (id) => ['GET', `/api/events/${id}`],
  book: (b) => ['POST', '/api/bookings', b],
  getBooking: (id) => ['GET', `/api/bookings/${id}`],
  pay: ({ bookingId, ...b }) => ['POST', `/api/bookings/${bookingId}/pay`, b],
  myBookings: () => ['GET', '/api/bookings/mine'],
  refundPreview: (id) => ['GET', `/api/bookings/${id}/refund-preview`],
  cancel: ({ bookingId, ...b }) => ['POST', `/api/bookings/${bookingId}/cancel`, b],
  joinWaitlist: ({ eventId, ...b }) => ['POST', `/api/events/${eventId}/waitlist`, b],
  myWaitlist: () => ['GET', '/api/waitlist/mine'],
  acceptOffer: ({ entryId }) => ['POST', `/api/waitlist/${entryId}/accept`],
  declineOffer: ({ entryId }) => ['POST', `/api/waitlist/${entryId}/decline`],
  organizerEvents: () => ['GET', '/api/organizer/events'],
  createEvent: (b) => ['POST', '/api/organizer/events', b],
  updateEvent: ({ id, ...b }) => ['PUT', `/api/organizer/events/${id}`, b],
  setPublished: ({ id, published }) => ['POST', `/api/organizer/events/${id}/publish`, { published }],
  staffEvents: () => ['GET', '/api/staff/events'],
  scan: ({ eventId, ...b }) => ['POST', `/api/staff/events/${eventId}/scan`, b],
};

// Turn whatever shape the server uses for errors into ApiError(code, message, details).
function normalizeError(status, body) {
  const e = body?.error ?? body ?? {};
  const code = e.code ?? (status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : 'HTTP_' + status);
  return new ApiError(code, e.message, e.details);
}

async function request([method, path, body]) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: 'include', // works if the server uses httpOnly cookies; see Build 7 notes in README
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('NETWORK');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = normalizeError(res.status, data);
    if (res.status === 401) window.dispatchEvent(new Event('auth:expired')); // one central place for session loss
    throw err;
  }
  return data;
}

export function createHttpApi() {
  return Object.fromEntries(Object.entries(ROUTES).map(([name, route]) => [name, (...args) => request(route(...args))]));
}
