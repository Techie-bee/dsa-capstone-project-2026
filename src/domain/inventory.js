import { DomainError } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { WaitlistQueue } from "./waitlistQueue.js";

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map()
  };
}

function validateStore(store) {
  if (
    !store ||
    typeof store !== "object" ||
    !(store.events instanceof Map) ||
    !(store.tiers instanceof Map) ||
    !(store.bookings instanceof Map) ||
    !(store.bookingsByReference instanceof Map) ||
    !(store.waitlists instanceof Map)
  ) {
    throw new DomainError(
      "A valid store is required",
      "VALIDATION"
    );
  }
}

function isValidDate(date) {
  if (typeof date !== "string") {
    return false;
  }

  const timestamp = Date.parse(date);

  if (Number.isNaN(timestamp)) {
    return false;
  }

  const datePart = date.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);

  const checkDate = new Date(Date.UTC(year, month - 1, day));

  return (
    /^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(date) &&
    checkDate.getUTCFullYear() === year &&
    checkDate.getUTCMonth() === month - 1 &&
    checkDate.getUTCDate() === day
  );
}

export function createEvent(store, eventData) {
  validateStore(store);

    if (
    !eventData ||
    typeof eventData !== "object" ||
    Array.isArray(eventData)
  ) {
    throw new DomainError(
      "Event information must be provided as an object",
      "VALIDATION"
    );
  }

  const { title, city, venue, date, isFree = false } = eventData;

  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof city !== "string" ||
    !city.trim() ||
    typeof venue !== "string" ||
    !venue.trim() ||
    !isValidDate(date) ||
    typeof isFree !== "boolean"
  ) {
    throw new DomainError(
      "A valid title, city, venue and date are required",
      "VALIDATION"
    );
  }

  const event = {
    id: newId(),
    title: title.trim(),
    city: city.trim(),
    venue: venue.trim(),
    date,
    status: "draft",
    isFree
  };

  store.events.set(event.id, event);

  return event;
}

export function addTier(store, eventId, tierData) {
  validateStore(store);

  const event = store.events.get(eventId);

    if (!event) {
    throw new DomainError("Event not found", "NOT_FOUND");
  }

    if (
    !tierData ||
    typeof tierData !== "object" ||
    Array.isArray(tierData)
  ) {
    throw new DomainError(
      "Ticket tier information must be provided as an object",
      "VALIDATION"
    );
  }

  const { name, priceCents, capacity } = tierData;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    !Number.isSafeInteger(priceCents) ||
    priceCents < 0 ||
    !Number.isSafeInteger(capacity) ||
    capacity < 1
  ) {
    throw new DomainError(
      "A valid name, price and capacity are required",
      "VALIDATION"
    );
  }

  const tier = {
    id: newId(),
    eventId,
    name: name.trim(),
    priceCents,
    capacity,
    sold: 0,
    seatsLeft: capacity
  };

  store.tiers.set(tier.id, tier);

  return tier;
}

export function bookTickets(store, bookingData) {
  validateStore(store);

  if (
    !bookingData ||
    typeof bookingData !== "object" ||
    Array.isArray(bookingData)
  ) {
    throw new DomainError(
      "Booking information must be provided as an object",
      "VALIDATION"
    );
  }

  const { tierId, attendeeId, quantity, createdAt = new Date().toISOString() } = bookingData;
  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("Ticket tier not found", "NOT_FOUND");
  }

  if (
    typeof attendeeId !== "string" ||
    !attendeeId.trim() ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  ) {
    throw new DomainError(
      "A valid attendee and quantity between 1 and 10 are required",
      "VALIDATION"
    );
  }

    if (tier.seatsLeft < quantity) {
    throw new DomainError(
      "Not enough tickets available",
      "SOLD_OUT"
    );
  }

  const totalCents = tier.priceCents * quantity;

  if (!Number.isSafeInteger(totalCents)) {
    throw new DomainError(
      "Booking total exceeds the supported amount",
      "VALIDATION"
    );
  }

   let reference = newReference();

  while (store.bookingsByReference.has(reference)) {
    reference = newReference();
  }

  const booking = {
    id: newId(),
    reference,
    tierId,
    eventId: tier.eventId,
    attendeeId: attendeeId.trim(),
    quantity,
    unitPriceCents: tier.priceCents,
    totalCents,
    status: "pending",
    createdAt,
    expiredAt: null
  };

  tier.sold += quantity;
  tier.seatsLeft -= quantity;

  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);

  return booking;
}

export function cancelBooking(store, bookingId, refund = {}) {
  validateStore(store);

  const booking = store.bookings.get(bookingId);

  if (!booking) {
    throw new DomainError("Booking not found", "NOT_FOUND");
  }

  if (!["pending", "paid"].includes(booking.status)) {
    throw new DomainError(
      "This booking cannot be cancelled",
      "INVALID_STATE"
    );
  }

  const tier = store.tiers.get(booking.tierId);

  if (!tier) {
    throw new DomainError("Ticket tier not found", "NOT_FOUND");
  }

  booking.status = "cancelled";
  booking.cancelledAt = refund.cancelledAt ?? new Date().toISOString();

  if (refund.expiredAt) {
    booking.expiredAt = refund.expiredAt;
  }

  booking.refundAmountCents = refund.refundAmountCents ?? 0;
  booking.refundTransactionId = refund.refundTransactionId ?? null;

  tier.sold -= booking.quantity;
  tier.seatsLeft += booking.quantity;

  return booking;
}

export function findBookingByReference(store, reference) {
  validateStore(store);

  if (typeof reference !== "string" || !reference.trim()) {
    throw new DomainError(
      "A valid booking reference is required",
      "VALIDATION"
    );
  }

  const booking = store.bookingsByReference.get(
    reference.trim().toUpperCase()
  );

  if (!booking) {
    throw new DomainError("Booking not found", "NOT_FOUND");
  }

  return booking;
}

export function joinWaitlist(store, tierId, attendeeId) {
  validateStore(store);

  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("Ticket tier not found", "NOT_FOUND");
  }

  if (
    typeof attendeeId !== "string" ||
    !attendeeId.trim()
  ) {
    throw new DomainError(
      "A valid attendee ID is required",
      "VALIDATION"
    );
  }

  if (tier.seatsLeft > 0) {
    throw new DomainError(
      "Tickets are still available",
      "NOT_SOLD_OUT"
    );
  }

  let queue = store.waitlists.get(tierId);

  if (!queue) {
    queue = new WaitlistQueue();
    store.waitlists.set(tierId, queue);
  }

  if (queue.contains((entry) => entry.attendeeId === attendeeId.trim())) {
    throw new DomainError(
      "Attendee is already on the waitlist",
      "ALREADY_ON_WAITLIST"
    );
  }

  const entry = {
    id: newId(),
    tierId,
    attendeeId: attendeeId.trim(),
    joinedAt: new Date().toISOString()
  };

  queue.enqueue(entry);

  return entry;
}

export function publishEvent(store, eventId) {
  validateStore(store);

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("Event not found", "NOT_FOUND");
  }

  const eventTiers = [...store.tiers.values()].filter(
    (tier) => tier.eventId === eventId
  );

  if (eventTiers.length === 0) {
    throw new DomainError(
      "An event must have at least one ticket tier before publishing",
      "INVALID_STATE"
    );
  }

  event.status = "published";

  return event;
}

export function unpublishEvent(store, eventId) {
  validateStore(store);

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("Event not found", "NOT_FOUND");
  }

  event.status = "draft";

  return event;
}

export function listEventSummaries(
  store,
  { publishedOnly = true } = {}
) {
  validateStore(store);

  const summaries = [];

  for (const event of store.events.values()) {
    if (publishedOnly && event.status !== "published") {
      continue;
    }

    const tiers = [...store.tiers.values()]
      .filter((tier) => tier.eventId === event.id)
      .map((tier) => ({ ...tier }));

    const cheapestPriceCents = tiers.length > 0
      ? Math.min(...tiers.map((tier) => tier.priceCents))
      : null;

    const seatsLeft = tiers.reduce(
      (total, tier) => total + tier.seatsLeft,
      0
    );

    summaries.push({
      ...event,
      tiers,
      cheapestPriceCents,
      seatsLeft
    });
  }

  return summaries;
}