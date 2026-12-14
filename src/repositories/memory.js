import {
  bookTickets,
  cancelBooking
} from "../domain/inventory.js";

export function createMemoryRepository() {
  const store = {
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
      quantity
    }) {
      const booking = bookTickets(store, {
        tierId,
        attendeeId,
        quantity
      });

      return booking;
    },

    async cancelBookingWithSeatRelease(bookingId) {
      return cancelBooking(store, bookingId);
    }
  };
}
