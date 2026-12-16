// stand-in for the course API. Same method names as http.js.

import { ApiError } from './errors.js';

const DAY = 86400000;
export const HOLD_MS = 5 * 60 * 1000; // unpaid booking hold
export const OFFER_MS = 2 * 60 * 1000; // waitlist offer window

// Mock-only "signature".
const sign = (s) => {
  let h = 2166136261;
  for (const c of `salt:${s}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36);
};

export function createMockApi({ latency = 250, clock = () => Date.now() } = {}) {
  let seq = 100;
  let sessionUserId = null;
  const nextId = (p) => `${p}_${++seq}`;
  const iso = (ms) => new Date(ms).toISOString();
  const t0 = clock();

  const users = [
    { id: 'u_att', name: 'Ada Okafor', email: 'ada@example.com', password: 'password', role: 'attendee' },
    { id: 'u_org', name: 'Bayo Studios', email: 'organizer@example.com', password: 'password', role: 'organizer' },
    { id: 'u_org2', name: 'Other Organizer', email: 'organizer2@example.com', password: 'password', role: 'organizer' },
    { id: 'u_staff', name: 'Chidi Door', email: 'staff@example.com', password: 'password', role: 'staff', assignedEventIds: ['e1'] },
  ];
  const events = [
    { id: 'e1', title: 'Lagos Jazz Night', category: 'Music', venue: 'Freedom Park, Lagos', city: 'Lagos', image: '/images/lagos-jazz-night.jpg', startsAt: iso(t0 + 10 * DAY), organizerId: 'u_org', published: true,
      tiers: [{ id: 't1', name: 'Regular', priceCents: 500000, capacity: 100, sold: 42 }, { id: 't2', name: 'VIP table', priceCents: 1500000, capacity: 10, sold: 9 }] },
    { id: 'e2', title: 'Product Design Workshop', category: 'Workshop', venue: 'Yaba Tech Hub', city: 'Lagos', image: '/images/design-workshop.jpg', startsAt: iso(t0 + 3 * DAY), organizerId: 'u_org', published: true,
      tiers: [{ id: 't3', name: 'Standard', priceCents: 250000, capacity: 30, sold: 30 }, { id: 't4', name: 'With mentor review', priceCents: 400000, capacity: 5, sold: 2 }] },
    { id: 'e3', title: 'Founders Breakfast', category: 'Business', venue: 'Victoria Island', city: 'Lagos', image: '/images/founders-breakfast.jpg', startsAt: iso(t0 + 1 * DAY), organizerId: 'u_org', published: true,
      tiers: [{ id: 't5', name: 'General', priceCents: 1200000, capacity: 40, sold: 10 }] },
    { id: 'e4', title: 'Abuja Startup Mixer', category: 'Business', venue: 'Maitama, Abuja', city: 'Abuja', image: '/images/startup-mixer.jpg', startsAt: iso(t0 + 6 * DAY), organizerId: 'u_org', published: true,
      tiers: [{ id: 't6', name: 'Entry', priceCents: 300000, capacity: 80, sold: 25 }] },
    { id: 'e5', title: 'Ibadan Food Festival', category: 'Music', venue: 'Cocoa House Grounds, Ibadan', city: 'Ibadan', image: '/images/food-festival.jpg', startsAt: iso(t0 + 15 * DAY), organizerId: 'u_org', published: true,
      tiers: [{ id: 't7', name: 'Day pass', priceCents: 200000, capacity: 200, sold: 120 }, { id: 't8', name: 'Tasting pass', priceCents: 700000, capacity: 50, sold: 20 }] },
  ];
  const bookings = [];
  const tickets = [];
  const waitlist = [];
  const idem = new Map();

  const tierById = (id) => events.flatMap((e) => e.tiers).find((t) => t.id === id);
  const eventById = (id) => events.find((e) => e.id === id);
  const left = (t) => t.capacity - t.sold;
  const publicUser = (u) => (u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null);
  const eventView = (e) => ({
    id: e.id,
    title: e.title,
    category: e.category,
    venue: e.venue,
    city: e.city,
    image: e.image,
    startsAt: e.startsAt,
    organizerId: e.organizerId,
    minPriceCents: e.tiers.length
      ? Math.min(...e.tiers.map((t) => t.priceCents))
      : null,
    seatsLeft: e.tiers.reduce((total, t) => total + left(t), 0),
    tiers: e.tiers.map((t) => ({
      id: t.id,
      name: t.name,
      priceCents: t.priceCents,
      capacity: t.capacity,
      sold: t.sold,
      left: left(t),
    })),
  });
  const ticketView = (k) => ({ id: k.id, eventId: k.eventId, used: k.used, payload: `${k.id}.${sign(k.id)}` });
  const bookingView = (b) => ({ ...b, eventTitle: eventById(b.eventId).title, tierName: tierById(b.tierId).name, serverNow: iso(clock()),
    tickets: b.status === 'PAID' ? tickets.filter((k) => k.bookingId === b.id).map(ticketView) : [] });

  const organizerView = (e) => {
    const paid = bookings.filter((b) => b.eventId === e.id && b.status === 'PAID');
    return { ...eventView(e), published: e.published, paidBookings: paid.length, revenueKobo: paid.reduce((s, b) => s + b.totalKobo, 0),
      waitlistCount: waitlist.filter((w) => w.eventId === e.id && ['WAITING', 'OFFERED'].includes(w.status)).length };
  };
  // The server is the judge of what an event may look like. The form only helps people fill it in.
  function validateEvent(d, { checkFuture }) {
    const bad = (m) => { throw new ApiError('INVALID_EVENT', m); };
    const text = (v) => String(v ?? '').trim();
    const title = text(d.title); if (!title) bad('Give the event a title.');
    const category = text(d.category); if (!category) bad('Choose a category.');
    const city = text(d.city); if (!city) bad('Add a city.');
    const venue = text(d.venue); if (!venue) bad('Add a venue.');
    if (!d.startsAt || Number.isNaN(Date.parse(d.startsAt))) bad('Pick a start date and time.');
    if (checkFuture && Date.parse(d.startsAt) <= clock()) bad('The start time must be in the future.');
    if (!Array.isArray(d.tiers) || d.tiers.length === 0) bad('Add at least one ticket type.');
    const tiers = d.tiers.map((t) => {
      const name = text(t.name); if (!name) bad('Every ticket type needs a name.');
      if (!Number.isInteger(t.priceCents) || t.priceCents < 0) bad(`Check the price for "${name}".`);
      if (!Number.isInteger(t.capacity) || t.capacity < 1) bad(`"${name}" needs a capacity of at least 1.`);
      return { id: t.id, name, priceCents: t.priceCents, capacity: t.capacity };
    });
    return { title, category, city, venue, startsAt: new Date(d.startsAt).toISOString(), tiers };
  }
  const ownEvent = (id, u) => {
    const e = events.find((x) => x.id === id && x.organizerId === u.id);
    if (!e) throw new ApiError('NOT_FOUND', 'Event not found');
    return e;
  };

  function requireUser(role) {
    const u = users.find((x) => x.id === sessionUserId);
    if (!u) throw new ApiError('UNAUTHENTICATED');
    if (role && u.role !== role) throw new ApiError('FORBIDDEN');
    return u;
  }
  const ownBooking = (id, u) => {
    const b = bookings.find((x) => x.id === id && x.userId === u.id);
    if (!b) throw new ApiError('NOT_FOUND', 'Booking not found');
    return b;
  };

  // Seats are released exactly once per booking/offer: only status transitions call release().
  function release(tierId, qty) {
    const t = tierById(tierId);
    t.sold = Math.max(0, t.sold - qty);
    promote(tierId);
  }
  // FIFO: the longest-waiting person gets an offer; the seat is reserved for them during the window.
  function promote(tierId) {
    const t = tierById(tierId);
    while (left(t) > 0) {
      const next = waitlist.filter((w) => w.tierId === tierId && w.status === 'WAITING').sort((a, b) => a.seq - b.seq)[0];
      if (!next) break;
      t.sold += 1;
      next.status = 'OFFERED';
      next.offerExpiresAt = iso(clock() + OFFER_MS);
    }
  }
  function expire() {
    const n = clock();
    for (const b of bookings) {
      if (b.status === 'PENDING_PAYMENT' && Date.parse(b.expiresAt) <= n) { b.status = 'EXPIRED'; release(b.tierId, b.quantity); }
    }
    for (const w of waitlist) {
      if (w.status === 'OFFERED' && Date.parse(w.offerExpiresAt) <= n) { w.status = 'EXPIRED'; release(w.tierId, 1); }
    }
  }
  function refundFor(b) {
    if (b.status !== 'PAID') return { percent: 0, refundKobo: 0 };
    const d = Date.parse(eventById(b.eventId).startsAt) - clock();
    const percent = d >= 7 * DAY ? 100 : d >= 2 * DAY ? 50 : 0; // mock policy; the real one comes from the API
    return { percent, refundKobo: Math.floor((b.totalKobo * percent) / 100) };
  }
  function newBooking(u, e, t, quantity) {
    const b = { id: nextId('bk'), ref: `BK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, userId: u.id, eventId: e.id, tierId: t.id,
      quantity, totalKobo: t.priceCents * quantity, status: 'PENDING_PAYMENT', expiresAt: iso(clock() + HOLD_MS), refundKobo: 0, createdAt: iso(clock()) };
    bookings.push(b);
    return b;
  }

  const call = (fn) => async (...args) => {
    if (latency) await new Promise((r) => setTimeout(r, latency));
    expire();
    return structuredClone(fn(...args));
  };

  return {
    // --- auth ---
    me: call(() => publicUser(users.find((u) => u.id === sessionUserId))),
    login: call(({ email, password }) => {
      const u = users.find((x) => x.email === email?.trim().toLowerCase() && x.password === password);
      if (!u) throw new ApiError('INVALID_CREDENTIALS');
      sessionUserId = u.id;
      return publicUser(u);
    }),
    signup: call(({ name, email, password }) => {
      const mail = email.trim().toLowerCase();
      if (users.some((u) => u.email === mail)) throw new ApiError('EMAIL_TAKEN');
      const u = { id: nextId('u'), name, email: mail, password, role: 'attendee' };
      users.push(u);
      sessionUserId = u.id;
      return publicUser(u);
    }),
    logout: call(() => { sessionUserId = null; return { ok: true }; }),

    // --- events ---
    listEvents: call(({
      q = '',
      category = '',
      city = '',
      from,
      to,
      maxPriceCents,
      sort = 'date',
    } = {}) => {
      const needle = q.trim().toLowerCase();

      const list = events.filter((e) => {
        if (!e.published) return false;
        if (category && e.category !== category) return false;
        if (city && e.city.toLowerCase() !== city.toLowerCase()) return false;
        if (needle && !`${e.title} ${e.venue}`.toLowerCase().includes(needle)) return false;

        const eventDate = Date.parse(e.startsAt);

        if (from && eventDate < Date.parse(from)) return false;

        if (to) {
          const endDate = Date.parse(to);
          const inclusiveEnd = /^\d{4}-\d{2}-\d{2}$/.test(to)
            ? endDate + DAY
            : endDate;
          if (eventDate >= inclusiveEnd) return false;
        }

        const cheapest = e.tiers.length
          ? Math.min(...e.tiers.map((t) => t.priceCents))
          : null;

        if (maxPriceCents !== undefined &&
            (cheapest === null || cheapest > maxPriceCents)) return false;

        return true;
      });

      const cheapest = (e) => e.tiers.length
        ? Math.min(...e.tiers.map((t) => t.priceCents))
        : null;

      const compareTitle = (a, b) =>
        a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

      list.sort((a, b) => {
        if (sort === 'price') {
          const priceA = cheapest(a);
          const priceB = cheapest(b);
          if (priceA === null && priceB !== null) return 1;
          if (priceA !== null && priceB === null) return -1;
          return (priceA ?? 0) - (priceB ?? 0) || compareTitle(a, b);
        }

        if (sort === 'availability') {
          const leftA = a.tiers.reduce((total, t) => total + left(t), 0);
          const leftB = b.tiers.reduce((total, t) => total + left(t), 0);
          return leftB - leftA || compareTitle(a, b);
        }

        return Date.parse(a.startsAt) - Date.parse(b.startsAt)
          || compareTitle(a, b);
      });

      return list.map(eventView);
    }),
    getEvent: call((id) => {
      const e = eventById(id);
      if (!e || !e.published) throw new ApiError('NOT_FOUND', 'Event not found');
      return eventView(e);
    }),

    // --- booking ---
    book: call(({ eventId, tierId, quantity, idempotencyKey }) => {
      const u = requireUser('attendee');
      if (idempotencyKey && idem.has(idempotencyKey)) return bookingView(idem.get(idempotencyKey));
      const e = eventById(eventId);
      const t = e?.tiers.find((x) => x.id === tierId);
      if (!e || !t) throw new ApiError('NOT_FOUND', 'Event or ticket type not found');
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) throw new ApiError('INVALID_QUANTITY');
      if (left(t) < quantity) throw new ApiError('SOLD_OUT', 'Not enough seats left', { left: left(t) });
      t.sold += quantity; // check and take in one synchronous step, like the atomic UPDATE in Build 5
      const b = newBooking(u, e, t, quantity);
      if (idempotencyKey) idem.set(idempotencyKey, b);
      return bookingView(b);
    }),
    getBooking: call((id) => bookingView(ownBooking(id, requireUser()))),
    pay: call(({ bookingId }) => {
      const u = requireUser();
      const b = ownBooking(bookingId, u);
      if (b.status === 'PAID') return bookingView(b); // repeat call is safe
      if (b.status !== 'PENDING_PAYMENT') throw new ApiError('BOOKING_EXPIRED');
      b.status = 'PAID';
      b.paidAt = iso(clock());
      for (let i = 0; i < b.quantity; i += 1) tickets.push({ id: nextId('tk'), bookingId: b.id, eventId: b.eventId, used: false });
      return bookingView(b);
    }),
    myBookings: call(() => {
      const u = requireUser('attendee');
      return bookings.filter((b) => b.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(bookingView);
    }),
    refundPreview: call((bookingId) => {
      const b = ownBooking(bookingId, requireUser());
      return { bookingId, ...refundFor(b), serverNow: iso(clock()) };
    }),
    cancel: call(({ bookingId, confirmRefundKobo }) => {
      const b = ownBooking(bookingId, requireUser());
      if (b.status === 'CANCELLED') throw new ApiError('ALREADY_CANCELLED');
      if (!['PAID', 'PENDING_PAYMENT'].includes(b.status)) throw new ApiError('NOT_CANCELLABLE');
      const r = refundFor(b);
      if (confirmRefundKobo !== r.refundKobo) throw new ApiError('REFUND_CHANGED', undefined, r);
      b.status = 'CANCELLED';
      b.refundKobo = r.refundKobo;
      release(b.tierId, b.quantity);
      return bookingView(b);
    }),

    // --- waitlist ---
    joinWaitlist: call(({ eventId, tierId }) => {
      const u = requireUser('attendee');
      const t = tierById(tierId);
      if (!t || !eventById(eventId)) throw new ApiError('NOT_FOUND');
      if (left(t) > 0) throw new ApiError('NOT_SOLD_OUT');
      if (bookings.some((b) => b.userId === u.id && b.eventId === eventId && ['PAID', 'PENDING_PAYMENT'].includes(b.status))) throw new ApiError('ALREADY_BOOKED');
      if (waitlist.some((w) => w.userId === u.id && w.tierId === tierId && ['WAITING', 'OFFERED'].includes(w.status))) throw new ApiError('ALREADY_ON_WAITLIST');
      const w = { id: nextId('wl'), userId: u.id, eventId, tierId, status: 'WAITING', seq: ++seq, joinedAt: iso(clock()) };
      waitlist.push(w);
      return { id: w.id, status: w.status };
    }),
    myWaitlist: call(() => {
      const u = requireUser('attendee');
      return waitlist.filter((w) => w.userId === u.id && ['WAITING', 'OFFERED', 'EXPIRED'].includes(w.status)).map((w) => ({
        id: w.id, status: w.status, eventId: w.eventId, eventTitle: eventById(w.eventId).title, tierName: tierById(w.tierId).name,
        position: w.status === 'WAITING' ? 1 + waitlist.filter((x) => x.tierId === w.tierId && x.status === 'WAITING' && x.seq < w.seq).length : null,
        offer: w.status === 'OFFERED' ? { expiresAt: w.offerExpiresAt, serverNow: iso(clock()) } : null,
      }));
    }),
    acceptOffer: call(({ entryId }) => {
      const u = requireUser('attendee');
      const w = waitlist.find((x) => x.id === entryId && x.userId === u.id);
      if (!w || w.status !== 'OFFERED') throw new ApiError('OFFER_EXPIRED');
      w.status = 'ACCEPTED';
      return bookingView(newBooking(u, eventById(w.eventId), tierById(w.tierId), 1)); // seat is already reserved
    }),
    declineOffer: call(({ entryId }) => {
      const u = requireUser('attendee');
      const w = waitlist.find((x) => x.id === entryId && x.userId === u.id);
      if (!w || w.status !== 'OFFERED') throw new ApiError('OFFER_EXPIRED');
      w.status = 'DECLINED';
      release(w.tierId, 1);
      return { ok: true };
    }),

    leaveWaitlist: call(({ entryId }) => {
      const u = requireUser('attendee');
      const w = waitlist.find((x) => x.id === entryId);

      if (!w) throw new ApiError('NOT_FOUND');
      if (w.userId !== u.id) throw new ApiError('FORBIDDEN');
      if (w.status !== 'WAITING') throw new ApiError('INVALID_STATE');

      w.status = 'CANCELLED';
      return { ok: true };
    }),

    // --- organizer ---
    organizerEvents: call(() => {
      const u = requireUser('organizer');
      return events.filter((e) => e.organizerId === u.id).map(organizerView);
    }),
    createEvent: call((data) => {
      const u = requireUser('organizer');
      const clean = validateEvent(data, { checkFuture: true });
      const e = { id: nextId('e'), title: clean.title, category: clean.category, city: clean.city, venue: clean.venue, startsAt: clean.startsAt,
        organizerId: u.id, published: false, // new events start as drafts
        tiers: clean.tiers.map((t) => ({ id: nextId('t'), name: t.name, priceCents: t.priceCents, capacity: t.capacity, sold: 0 })) };
      events.push(e);
      return organizerView(e);
    }),
    updateEvent: call((data) => {
      const e = ownEvent(data.id, requireUser('organizer'));
      const clean = validateEvent(data, { checkFuture: data.startsAt !== e.startsAt });
      const next = new Map(clean.tiers.filter((t) => t.id).map((t) => [t.id, t]));
      if ([...next.keys()].some((id) => !e.tiers.some((o) => o.id === id))) throw new ApiError('NOT_FOUND', 'Unknown ticket type');
      // check every tier rule before changing anything, so a failed save leaves the event untouched
      for (const old of e.tiers) {
        const t = next.get(old.id);
        if (!t && old.sold > 0) throw new ApiError('INVALID_EVENT', `You can't remove "${old.name}" because ${old.sold} tickets were already sold.`);
        if (t && t.capacity < old.sold) throw new ApiError('INVALID_EVENT', `Capacity for "${old.name}" can't be lower than the ${old.sold} tickets already sold.`);
      }
      const tiers = clean.tiers.map((t) => {
        const old = e.tiers.find((o) => o.id === t.id);
        return old ? { ...old, name: t.name, priceCents: t.priceCents, capacity: t.capacity }
          : { id: nextId('t'), name: t.name, priceCents: t.priceCents, capacity: t.capacity, sold: 0 };
      });
      Object.assign(e, { title: clean.title, category: clean.category, city: clean.city, venue: clean.venue, startsAt: clean.startsAt, tiers });
      tiers.forEach((t) => promote(t.id)); // more capacity can free seats for people waiting
      return organizerView(e);
    }),
    setPublished: call(({ id, published }) => {
      const e = ownEvent(id, requireUser('organizer'));
      if (published && Date.parse(e.startsAt) <= clock()) throw new ApiError('INVALID_EVENT', 'Only upcoming events can be published.');
      e.published = Boolean(published);
      return organizerView(e);
    }),

    // --- staff ---
    staffEvents: call(() => {
      const u = requireUser('staff');
      return events.filter((e) => u.assignedEventIds.includes(e.id)).map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt }));
    }),
    scan: call(({ eventId, payload, ticketReference, ticketId }) => {
      const u = requireUser('staff');
      if (!u.assignedEventIds.includes(eventId)) throw new ApiError('FORBIDDEN');

      // Reject requests that provide multiple check-in credentials.
      if (ticketReference && ticketId) return { result: 'FORGED' };

      const manualCredential = ticketId ?? ticketReference;

      if (typeof manualCredential === 'string' && manualCredential.trim()) {
        if (payload) return { result: 'FORGED' };

        const credential = manualCredential.trim().toUpperCase();

        // An individual ticket ID uses only that ticket.
        if (ticketId) {
          const ticket = tickets.find(
            (item) => String(item.id).toUpperCase() === credential
          );

          if (!ticket) return { result: 'FORGED' };
          if (ticket.eventId !== eventId) return { result: 'WRONG_EVENT' };

          const booking = bookings.find((item) => item.id === ticket.bookingId);
          if (!booking || booking.status !== 'PAID') return { result: 'FORGED' };
          if (ticket.used) return { result: 'ALREADY_USED' };

          ticket.used = true;
          return { result: 'VALID' };
        }

        // Preserve booking-reference check-in behaviour.
        const booking = bookings.find(
          (b) => b.ref.toUpperCase() === credential
        );

        if (!booking) return { result: 'FORGED' };
        if (booking.eventId !== eventId) return { result: 'WRONG_EVENT' };
        if (booking.status !== 'PAID') return { result: 'FORGED' };

        const bookingTickets = tickets.filter(
          (ticket) => ticket.bookingId === booking.id
        );

        if (bookingTickets.length === 0) return { result: 'FORGED' };
        if (bookingTickets.some((ticket) => ticket.used)) {
          return { result: 'ALREADY_USED' };
        }

        bookingTickets.forEach((ticket) => {
          ticket.used = true;
        });

        return { result: 'VALID' };
      }

      // Keep the existing signed QR-ticket validation.
      const [tid, sig] = String(payload ?? '').trim().split('.');
      const k = tickets.find((x) => x.id === tid);
      if (!k || sig !== sign(tid)) return { result: 'FORGED' };
      if (k.eventId !== eventId) return { result: 'WRONG_EVENT' };
      if (k.used) return { result: 'ALREADY_USED' };
      k.used = true;
      return { result: 'VALID' };
    }),
  };
}
