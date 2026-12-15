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

    async cancelBookingWithSeatRelease(bookingId, options) {
      return cancelBooking(store, bookingId, options);
    },

    // Waitlist
    async joinWaitlist({ tierId, attendeeId, joinedAt = new Date().toISOString(), quantity = 1 }) {
      const tier = store.tiers.get(tierId);
      if (!tier) throw new DomainError("Ticket tier not found", "NOT_FOUND");

      const held = tier.held ?? 0;
      const available = tier.capacity - (tier.sold ?? 0) - held;
      if (available > 0) {
        throw new DomainError("Tickets are still available", "NOT_SOLD_OUT");
      }

      if ([...store.waitlists.values()].some(
        (entry) => entry.tierId === tierId &&
          entry.attendeeId === attendeeId &&
          ["waiting", "offered"].includes(entry.status)
      )) {
        throw new DomainError("Attendee is already on the waitlist", "ALREADY_ON_WAITLIST");
      }

      const entry = {
        id: newId(), tierId, attendeeId,
        status: "waiting", joinedAt, offerExpiresAt: null, quantity
      };
      store.waitlists.set(entry.id, entry);
      return entry;
    },

    async getWaitlistEntriesForAttendee(attendeeId) {
      return [...store.waitlists.values()]
        .filter((entry) => entry.attendeeId === attendeeId)
        .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
        .map((entry) => {
          const tier = store.tiers.get(entry.tierId);
          const event = tier ? store.events.get(tier.eventId) : null;
          const queue = [...store.waitlists.values()]
            .filter((item) => item.tierId === entry.tierId && item.status === "waiting")
            .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
          return {
            ...entry,
            eventTitle: event?.title ?? "",
            tierName: tier?.name ?? "",
            position: entry.status === "waiting"
              ? queue.findIndex((item) => item.id === entry.id) + 1
              : null
          };
        });
    },

    async declineWaitlistOffer(entryId) {
      const entry = store.waitlists.get(entryId);
      if (!entry || entry.status !== "offered") {
        throw new DomainError("Waitlist offer is no longer active", "OFFER_EXPIRED");
      }
      const tier = store.tiers.get(entry.tierId);
      if (!tier || (tier.held ?? 0) < entry.quantity) {
        throw new DomainError("Unable to release offer hold", "INVALID_STATE");
      }
      tier.held -= entry.quantity;
      tier.seatsLeft = tier.capacity - (tier.sold ?? 0) - tier.held;
      entry.status = "expired";
      return { id: entry.id, tierId: entry.tierId, quantity: entry.quantity };
    },

    async getNextWaitlistEntry(tierId) {
      return [...store.waitlists.values()]
        .filter((entry) => entry.tierId === tierId && entry.status === "waiting")
        .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
        [0] ?? null;
    },

    async createWaitlistOffer(entryId, expiresAt) {
      const entry = store.waitlists.get(entryId);
      if (!entry || entry.status !== "waiting") {
        throw new DomainError("Waitlist entry is no longer waiting", "INVALID_STATE");
      }

      const tier = store.tiers.get(entry.tierId);
      if (!tier) throw new DomainError("Ticket tier not found", "NOT_FOUND");

      const held = tier.held ?? 0;
      const sold = tier.sold ?? 0;
      if (tier.capacity - sold - held < entry.quantity) return null;

      tier.held = held + entry.quantity;
      tier.seatsLeft = tier.capacity - sold - tier.held;
      entry.status = "offered";
      entry.offerExpiresAt = expiresAt;
      return entry;
    },

    async getWaitlistEntry(entryId) {
      return store.waitlists.get(entryId) ?? null;
    },

    async getExpiredWaitlistOffers(now) {
      const nowTime = new Date(now).getTime();
      return [...store.waitlists.values()].filter(
        (entry) => entry.status === "offered" &&
          new Date(entry.offerExpiresAt).getTime() <= nowTime
      );
    },

    async expireWaitlistOffer(entryId, now) {
      const entry = store.waitlists.get(entryId);
      if (!entry || entry.status !== "offered" ||
          new Date(entry.offerExpiresAt).getTime() > new Date(now).getTime()) {
        return null;
      }

      const tier = store.tiers.get(entry.tierId);
      if (!tier || (tier.held ?? 0) < entry.quantity) {
        throw new DomainError("Unable to release expired offer hold", "INVALID_STATE");
      }

      tier.held -= entry.quantity;
      tier.seatsLeft = tier.capacity - (tier.sold ?? 0) - tier.held;
      entry.status = "expired";
      return { id: entry.id, tierId: entry.tierId, quantity: entry.quantity };
    },

    async acceptWaitlistOffer(entryId, { now = new Date().toISOString(), createdAt = now } = {}) {
      const entry = store.waitlists.get(entryId);
      if (!entry || entry.status !== "offered") {
        throw new DomainError("Waitlist offer has expired", "OFFER_EXPIRED");
      }

      const tier = store.tiers.get(entry.tierId);
      if (!tier || (tier.held ?? 0) < entry.quantity) {
        throw new DomainError("Offer seat hold is missing", "INVALID_STATE");
      }

      if (new Date(now).getTime() >= new Date(entry.offerExpiresAt).getTime()) {
        tier.held -= entry.quantity;
        tier.seatsLeft = tier.capacity - (tier.sold ?? 0) - tier.held;
        entry.status = "expired";
        throw new DomainError("Waitlist offer has expired", "OFFER_EXPIRED");
      }

      const booking = {
        id: newId(),
        reference: newReference(),
        eventId: tier.eventId,
        tierId: entry.tierId,
        attendeeId: entry.attendeeId,
        quantity: entry.quantity,
        unitPriceCents: tier.priceCents,
        totalCents: tier.priceCents * entry.quantity,
        status: "pending",
        createdAt,
        paidAt: null,
        cancelledAt: null,
        transactionId: null
      };

      tier.held -= entry.quantity;
      tier.sold = (tier.sold ?? 0) + entry.quantity;
      tier.seatsLeft = tier.capacity - tier.sold - tier.held;

      entry.status = "accepted";
      store.bookings.set(booking.id, booking);
      store.bookingsByReference.set(booking.reference, booking);
      return booking;
    },

    async cancelPaidBookingWithSeatRelease(
      bookingId,
      { refundedAmountCents, refundTransactionId }
    ) {
      const booking = store.bookings.get(bookingId);

      if (!booking) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      if (booking.status !== "paid") {
        const error = new Error(
          "Only paid bookings can use paid cancellation"
        );
        error.code = "INVALID_STATE";
        throw error;
      }

      const tier = store.tiers.get(booking.tierId);

      if (!tier) {
        const error = new Error("Ticket tier not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      if (
        !Number.isSafeInteger(refundedAmountCents) ||
        refundedAmountCents < 0 ||
        refundedAmountCents > booking.totalCents
      ) {
        const error = new Error("Invalid refund amount");
        error.code = "VALIDATION";
        throw error;
      }

      booking.status = refundedAmountCents > 0
        ? "refunded"
        : "cancelled";
      booking.cancelledAt = new Date().toISOString();
      booking.refundedAmountCents = refundedAmountCents;
      booking.refundTransactionId = refundTransactionId ?? null;

      tier.sold -= booking.quantity;
      tier.seatsLeft += booking.quantity;

      return booking;
    }
  };
}
