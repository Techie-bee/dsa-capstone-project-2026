import {
  bookTickets,
  cancelBooking
} from "../domain/inventory.js";

import {
  assertTransition,
  BOOKING_STATES
} from "../domain/bookingStateMachine.js";

import { DomainError } from "../domain/errors.js";

function requireUser(userId) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new DomainError("User identity is required", "UNAUTHENTICATED");
  }

  return userId.trim();
}

function toApiBooking(booking) {
  return {
    reference: booking.reference,
    eventId: booking.eventId,
    tierId: booking.tierId,
    quantity: booking.quantity,
    amountCents: booking.totalCents,
    status: booking.status,
    createdAt: booking.createdAt,
    paidAt: booking.paidAt ?? null,
    cancelledAt: booking.cancelledAt ?? null
  };
}

export function createBookingService(repository, paymentGateway) {
  if (
    !repository ||
    typeof repository.getDomainStore !== "function" ||
    !paymentGateway ||
    typeof paymentGateway.charge !== "function"
  ) {
    throw new TypeError("A valid repository and payment gateway are required");
  }

  const store = repository.getDomainStore();

  return {
    async create(userId, bookingData) {
      const attendeeId = requireUser(userId);
      const tier = await repository.getTier(bookingData?.tierId);

      if (!tier) {
        throw new DomainError("Ticket tier not found", "NOT_FOUND");
      }

      const event = await repository.getEvent(tier.eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      if (event.status !== "published") {
        throw new DomainError(
          "Tickets can only be booked for published events",
          "INVALID_STATE"
        );
      }

      const booking = bookTickets(store, {
        tierId: bookingData.tierId,
        attendeeId,
        quantity: bookingData?.quantity
      });

      await repository.saveBooking(booking);
      await repository.saveTier(tier);

      return toApiBooking(booking);
    },

    async getByReference(userId, reference) {
      const attendeeId = requireUser(userId);
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        throw new DomainError("Booking not found", "NOT_FOUND");
      }

      if (booking.attendeeId !== attendeeId) {
        throw new DomainError(
          "You are not allowed to access this booking",
          "FORBIDDEN"
        );
      }

      return toApiBooking(booking);
    },

    async pay(userId, reference, paymentToken) {
      const attendeeId = requireUser(userId);
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        throw new DomainError("Booking not found", "NOT_FOUND");
      }

      if (booking.attendeeId !== attendeeId) {
        throw new DomainError(
          "You are not allowed to pay for this booking",
          "FORBIDDEN"
        );
      }

      assertTransition(booking.status, BOOKING_STATES.PAID);

      if (typeof paymentToken !== "string" || !paymentToken.trim()) {
        throw new DomainError(
          "A payment token is required",
          "VALIDATION"
        );
      }

      const paymentResult = await paymentGateway.charge({
        paymentToken: paymentToken.trim(),
        amountCents: booking.totalCents
      });

      if (paymentResult?.status !== "succeeded") {
        throw new DomainError(
          "Payment was declined. You can try again.",
          "PAYMENT_DECLINED"
        );
      }

      booking.status = BOOKING_STATES.PAID;
      booking.paidAt = new Date().toISOString();

      await repository.saveBooking(booking);

      return toApiBooking(booking);
    },

    async cancel(userId, reference) {
      const attendeeId = requireUser(userId);
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        throw new DomainError("Booking not found", "NOT_FOUND");
      }

      if (booking.attendeeId !== attendeeId) {
        throw new DomainError(
          "You are not allowed to cancel this booking",
          "FORBIDDEN"
        );
      }

      if (booking.status !== BOOKING_STATES.PENDING) {
        throw new DomainError(
          "Only pending bookings can be cancelled",
          "INVALID_STATE"
        );
      }

      const cancelledBooking = cancelBooking(store, booking.id);

      const tier = await repository.getTier(booking.tierId);

      if (tier) {
        await repository.saveTier(tier);
      }

      await repository.saveBooking(cancelledBooking);

      return toApiBooking(cancelledBooking);
    }
  };
}