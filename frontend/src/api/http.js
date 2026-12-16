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
  leaveWaitlist: ({ entryId }) => ['POST', `/api/waitlist/${entryId}/leave`],
  organizerEvents: () => ['GET', '/api/organizer/events'],
  createEvent: (b) => ['POST', '/api/events', b],
  addTicketTier: ({ eventId, ...b }) => ['POST', `/api/events/${eventId}/tiers`, b],
  updateEvent: ({ id, ...b }) => ['PUT', `/api/organizer/events/${id}`, b],
  setPublished: ({ id, published }) => ['POST', `/api/events/${id}/${published ? 'publish' : 'unpublish'}`],
  deleteEvent: (id) => ['DELETE', `/api/events/${id}`],
  staffEvents: () => ['GET', '/api/staff/events'],
  scan: ({ eventId, payload, ticketToken, ticketReference, ticketId }) => [
    'POST',
    '/api/checkin',
    ticketId
      ? { eventId, ticketId }
      : ticketReference
        ? { eventId, ticketReference }
        : { eventId, ticketToken: ticketToken ?? payload }
  ],
};

// ── Normalizers: real backend shape → the mock shape the pages expect ────────
const num = (...vals) => vals.find((v) => typeof v === 'number') ?? 0;

function normTier(t) {
  return {
    ...t,
    priceCents: num(t.priceCents, t.price),
    left: num(t.left, t.seatsLeft),
    sold: num(t.sold),
    capacity: num(t.capacity),
  };
}

function normEvent(e) {
  if (!e || typeof e !== 'object') return e;
  const tiers = Array.isArray(e.tiers) ? e.tiers.map(normTier) : null;
  const summaryPrice = num(e.minPriceCents);
  const summaryLeft = num(e.seatsLeft);
  return {
    ...e,
    published: e.published ?? e.status === 'published',
    category: e.category ?? '',
    // Summary fields for list pages (EventsPage/Landing use these)
    minPriceCents: summaryPrice,
    seatsLeft: summaryLeft,
    // Detail pages get real tiers; list pages get none (pages use summary fields)
    tiers,
  };
}

function normBooking(b) {
  if (!b || typeof b !== 'object') return b;
  const raw = String(b.status ?? '').toUpperCase();
  const status =
    raw === 'CONFIRMED' || raw === 'PAID' ? 'PAID' :
    raw === 'PENDING' || raw === 'PENDING_PAYMENT' ? 'PENDING_PAYMENT' :
    raw === 'CANCELLED' ? 'CANCELLED' :
    raw === 'EXPIRED' ? 'EXPIRED' :
    raw === 'CHECKED_IN' ? 'CHECKED_IN' : raw;

  // Attach tier name from a known tier if present (resolved in components)
  return {
    ...b,
    id: b.id ?? b.reference,
    ref: b.ref ?? b.reference ?? b.id,
    status,
    totalKobo: num(b.totalKobo, b.amountCents, b.totalCents),
    quantity: num(b.quantity) || (Array.isArray(b.tickets) ? b.tickets.length : 1),
    tierName: b.tierName ?? b.tier?.name ?? '',
    ticketToken: b.ticketToken ?? null,
    tickets: Array.isArray(b.tickets)
      ? b.tickets
      : b.ticketToken
        ? [{ id: b.reference ?? b.id, payload: b.ticketToken, used: status === 'CHECKED_IN' }]
        : [],
  };
}

function normWaitlistEntry(entry) {
  const status = String(entry?.status ?? '').toUpperCase();
  return {
    ...entry,
    status: status === 'EXPIRED' ? 'EXPIRED' : status,
    offer: entry?.offer ?? (entry?.offerExpiresAt ? {
      expiresAt: entry.offerExpiresAt,
      serverNow: new Date().toISOString(),
    } : null),
  };
}

const NORMALIZE = {
  listEvents: (r) => (r?.events ?? r ?? []).map(normEvent),
  organizerEvents: (r) => (r?.events ?? r ?? []).map(normEvent),
  getEvent: normEvent,
  setPublished: normEvent,
  book: normBooking,
  acceptOffer: normBooking,
  getBooking: normBooking,
  pay: normBooking,
  cancel: normBooking,
  myBookings: (r) => (r?.bookings ?? r ?? []).map(normBooking),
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
      credentials: 'include',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(localStorage.getItem('authToken') ? { Authorization: `Bearer ${localStorage.getItem('authToken')}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('NETWORK');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = normalizeError(res.status, data);
    if (res.status === 401) window.dispatchEvent(new Event('auth:expired'));
    throw err;
  }
  return data;
}

export function createHttpApi() {
  return Object.fromEntries(
    Object.entries(ROUTES).map(([name, route]) => [
      name,
      async (...args) => {
        const data = await request(route(...args));
        const norm = NORMALIZE[name];
        return norm ? norm(data) : data;
      },
    ])
  );
}