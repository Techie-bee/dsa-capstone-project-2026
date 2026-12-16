import {
  bookTickets,
  cancelBooking
} from "../domain/inventory.js";
import { DomainError } from "../domain/errors.js";
import { newId, newReference } from "../domain/ids.js";

export function createMemoryRepository() {
  const store = {
    users: new Map(),
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map()
  };

  const WAITLIST_OFFER_MS = 2 * 60 * 1000;

  function getQueue(tierId) {
    let queue = store.waitlists.get(tierId);
    if (!queue) {
      queue = [];
      store.waitlists.set(tierId, queue);
    }
    return queue;
  }

  function promoteWaitlist(tierId, now) {
    const tier = store.tiers.get(tierId);
    if (!tier) return;

    const queue = getQueue(tierId);

    while (tier.seatsLeft > 0) {
      const next = queue.find((entry) => entry.status === "waiting");
      if (!next) return;

      next.status = "offered";
      next.offerExpiresAt = new Date(
        Date.parse(now) + WAITLIST_OFFER_MS
      ).toISOString();

      tier.sold += 1;
      tier.seatsLeft -= 1;
    }
  }

  function expireWaitlistOffersInternal(now) {
    for (const [tierId, queue] of store.waitlists) {
      const tier = store.tiers.get(tierId);
      if (!tier) continue;

      for (const entry of queue) {
        if (
          entry.status === "offered" &&
          entry.offerExpiresAt &&
          Date.parse(entry.offerExpiresAt) <= Date.parse(now)
        ) {
          entry.status = "expired";
          tier.sold -= 1;
          tier.seatsLeft += 1;
        }
      }

      promoteWaitlist(tierId, now);
    }
  }

  return {
    // Temporary bridge for our existing domain functions.
    getDomainStore() {
      return store;
    },

    // Users
    async createUser(user) {
      const email = user.email.trim().toLowerCase();

      const existingUser = [...store.users.values()].find(
        (savedUser) => savedUser.email === email
      );

      if (existingUser) {
        const error = new Error("Email is already registered");
        error.code = "EMAIL_TAKEN";
        throw error;
      }

      const savedUser = { ...user, email };
      store.users.set(savedUser.id, savedUser);

      return savedUser;
    },

    async getUserByEmail(email) {
      const normalizedEmail = email.trim().toLowerCase();

      return [...store.users.values()].find(
        (user) => user.email === normalizedEmail
      ) ?? null;
    },

    async getUserById(id) {
      return store.users.get(id) ?? null;
    },

    async getAllUsers() {
      return [...store.users.values()];
    },

    // Events
    async getEvent(id) {
      return store.events.get(id) ?? null;
    },

    async getAllEvents() {
      return [...store.events.values()];
    },

    async saveEvent(event) {
      store.events.set(event.id, event);
      return event;
    },

    async deleteEvent(id) {
      const event = store.events.get(id);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      const hasBookings = [...store.bookings.values()].some(
        (booking) => booking.eventId === id
      );

      if (hasBookings) {
        throw new DomainError(
          "Cannot delete an event with existing bookings",
          "INVALID_STATE"
        );
      }

      for (const [tierId, tier] of store.tiers) {
        if (tier.eventId === id) {
          store.tiers.delete(tierId);
        }
      }

      store.events.delete(id);
      return true;
    },

    // Ticket tiers
    async getTier(id) {
      return store.tiers.get(id) ?? null;
    },

    async getTiersForEvent(eventId) {
      return [...store.tiers.values()].filter(
        (tier) => tier.eventId === eventId
      );
    },

    async getAllTiers() {
      return [...store.tiers.values()];
    },

    async saveTier(tier) {
      store.tiers.set(tier.id, tier);
      return tier;
    },

    // Bookings
    async getBooking(id) {
      return store.bookings.get(id) ?? null;
    },

    async getBookingByReference(reference) {
      if (typeof reference !== "string") {
        return null;
      }

      const normalizedReference = reference.trim().toUpperCase();

      return store.bookingsByReference.get(normalizedReference) ?? null;
    },

    async expireWaitlistOffers(now = new Date().toISOString()) {
      expireWaitlistOffersInternal(now);
    },

    async getAllBookings() {
      return [...store.bookings.values()];
    },

    async saveBooking(booking) {
      store.bookings.set(booking.id, booking);
      store.bookingsByReference.set(
        booking.reference.toUpperCase(),
        booking
      );

      return booking;
    },

    async createBookingWithSeatReservation({
      tierId,
      attendeeId,
      quantity,
      createdAt = new Date().toISOString()
    }) {
      const booking = bookTickets(store, {
        tierId,
        attendeeId,
        quantity,
        createdAt
      });

      return booking;
    },

    async joinWaitlist({
      eventId,
      tierId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      const event = store.events.get(eventId);
      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }
      if (event.status !== "published") {
        throw new DomainError("Event is not available", "INVALID_STATE");
      }

      const tier = store.tiers.get(tierId);
      if (!tier || tier.eventId !== eventId) {
        throw new DomainError("Ticket tier not found", "NOT_FOUND");
      }
      if (tier.seatsLeft > 0) {
        throw new DomainError("Tickets are still available", "NOT_SOLD_OUT");
      }

      const existingBooking = [...store.bookings.values()].find(
        (booking) =>
          booking.attendeeId === attendeeId &&
          booking.eventId === eventId &&
          ["pending", "paid", "checked_in"].includes(booking.status)
      );
      if (existingBooking) {
        throw new DomainError(
          "You already have a booking for this event",
          "DUPLICATE"
        );
      }

      const queue = getQueue(tierId);
      const duplicate = queue.find(
        (entry) =>
          entry.attendeeId === attendeeId &&
          ["waiting", "offered"].includes(entry.status)
      );
      if (duplicate) {
        throw new DomainError(
          "You are already on this ticket tier's waitlist",
          "DUPLICATE"
        );
      }

      const entry = {
        id: newId(),
        eventId,
        tierId,
        attendeeId,
        status: "waiting",
        joinedAt: now,
        sequence: queue.length + 1
      };
      queue.push(entry);
      return entry;
    },

    async getMyWaitlist(attendeeId, now = new Date().toISOString()) {
      expireWaitlistOffersInternal(now);

      const entries = [];
      for (const [tierId, queue] of store.waitlists) {
        const waiting = queue.filter((entry) => entry.status === "waiting");

        for (const entry of queue) {
          if (entry.attendeeId !== attendeeId) continue;

          const event = store.events.get(entry.eventId);
          const tier = store.tiers.get(tierId);

          entries.push({
            id: entry.id,
            eventId: entry.eventId,
            tierId: entry.tierId,
            eventTitle: event?.title ?? "",
            tierName: tier?.name ?? "",
            status: entry.status.toUpperCase(),
            joinedAt: entry.joinedAt,
            ...(entry.status === "waiting"
              ? { position: waiting.indexOf(entry) + 1 }
              : {}),
            ...(entry.status === "offered"
              ? {
                  offer: {
                    expiresAt: entry.offerExpiresAt,
                    serverNow: now
                  }
                }
              : {})
          });
        }
      }
      return entries;
    },

    async acceptWaitlistOffer({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      expireWaitlistOffersInternal(now);

      const entry = [...store.waitlists.values()]
        .flat()
        .find((item) => item.id === entryId);

      if (!entry) {
        throw new DomainError("Waitlist entry not found", "NOT_FOUND");
      }
      if (entry.attendeeId !== attendeeId) {
        throw new DomainError("You cannot accept this offer", "FORBIDDEN");
      }
      if (entry.status !== "offered") {
        throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
      }

      const tier = store.tiers.get(entry.tierId);
      if (!tier) {
        throw new DomainError("Ticket tier not found", "NOT_FOUND");
      }

      let reference = newReference();
      while (store.bookingsByReference.has(reference)) {
        reference = newReference();
      }

      const booking = {
        id: newId(),
        reference,
        eventId: entry.eventId,
        tierId: entry.tierId,
        attendeeId,
        quantity: 1,
        unitPriceCents: tier.priceCents,
        totalCents: tier.priceCents,
        status: "pending",
        createdAt: now,
        paidAt: null,
        cancelledAt: null,
        refundAmountCents: 0,
        transactionId: null,
        refundTransactionId: null,
        checkedInAt: null
      };

      entry.status = "accepted";
      store.bookings.set(booking.id, booking);
      store.bookingsByReference.set(booking.reference, booking);
      return booking;
    },

    async leaveWaitlist({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      expireWaitlistOffersInternal(now);

      const entry = [...store.waitlists.values()]
        .flat()
        .find((item) => item.id === entryId);

      if (!entry) {
        throw new DomainError("Waitlist entry not found", "NOT_FOUND");
      }

      if (entry.attendeeId !== attendeeId) {
        throw new DomainError("You cannot leave this waitlist entry", "FORBIDDEN");
      }

      if (entry.status !== "waiting") {
        throw new DomainError("Only waiting entries can be cancelled", "INVALID_STATE");
      }

      entry.status = "cancelled";
      return { ...entry };
    },

    async declineWaitlistOffer({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      expireWaitlistOffersInternal(now);

      const entry = [...store.waitlists.values()]
        .flat()
        .find((item) => item.id === entryId);

      if (!entry) {
        throw new DomainError("Waitlist entry not found", "NOT_FOUND");
      }
      if (entry.attendeeId !== attendeeId) {
        throw new DomainError("You cannot decline this offer", "FORBIDDEN");
      }
      if (entry.status !== "offered") {
        throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
      }

      const tier = store.tiers.get(entry.tierId);
      if (!tier || tier.sold < 1) {
        throw new DomainError("Unable to release the offered ticket", "INVALID_STATE");
      }

      entry.status = "declined";
      tier.sold -= 1;
      tier.seatsLeft += 1;
      promoteWaitlist(entry.tierId, now);
      return { ...entry };
    },

    async checkInBooking(reference, eventId, checkedInAt) {
      const normalizedReference = reference.trim().toUpperCase();

      const booking = [...store.bookings.values()].find(
        (item) => item.reference.toUpperCase() === normalizedReference
      );

      if (!booking) {
        return { status: "not_found" };
      }

      if (booking.eventId !== eventId) {
        return { status: "wrong_event" };
      }

      if (booking.status === "checked_in") {
        return {
          status: "duplicate",
          checkedInAt: booking.checkedInAt
        };
      }

      if (booking.status === "cancelled" || booking.status === "refunded") {
        return { status: "cancelled" };
      }

      if (booking.status !== "paid") {
        return { status: "invalid_state" };
      }

      booking.status = "checked_in";
      booking.checkedInAt = checkedInAt;
      store.bookings.set(booking.id, booking);

      return { status: "checked_in", checkedInAt };
    },

    async expireBookingWithSeatRelease(bookingId, now = new Date().toISOString()) {
      const booking = store.bookings.get(bookingId);

      if (!booking) {
        throw new DomainError("Booking not found", "NOT_FOUND");
      }

      const expired =
        booking.status === "pending" &&
        Date.parse(now) >= Date.parse(booking.createdAt) + 420000;

      if (!expired) {
        return { booking, expired: false };
      }

      const cancelledBooking = cancelBooking(store, bookingId);
      cancelledBooking.cancelledAt = now;
      cancelledBooking.expiredAt = now;
      store.bookings.set(bookingId, cancelledBooking);

      expireWaitlistOffersInternal(now);
      promoteWaitlist(booking.tierId, now);

      return { booking: cancelledBooking, expired: true };
    },

    async cancelBookingWithSeatRelease(bookingId, refund = {}) {
      const booking = store.bookings.get(bookingId);
      if (!booking) {
        throw new DomainError("Booking not found", "NOT_FOUND");
      }

      const cancelled = cancelBooking(store, bookingId, refund);
      const now = refund.cancelledAt ?? new Date().toISOString();
      cancelled.cancelledAt = now;
      expireWaitlistOffersInternal(now);
      promoteWaitlist(booking.tierId, now);
      return cancelled;
    }
  };
}
