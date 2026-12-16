import {
  assertTransition,
  BOOKING_STATES
} from "../domain/bookingStateMachine.js";

import { DomainError } from "../domain/errors.js";
import { signTicketToken } from "../lib/ticketToken.js";

const HOLD_MS = 420000;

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
    refundKobo: booking.refundAmountCents ?? 0,
    status: booking.status,
    createdAt: booking.createdAt,
    expiresAt: new Date(Date.parse(booking.createdAt) + HOLD_MS).toISOString(),
    serverNow: new Date().toISOString(),
    paidAt: booking.paidAt ?? null,
    cancelledAt: booking.cancelledAt ?? null,
    ticketToken: booking.status === BOOKING_STATES.PAID ||
      booking.status === BOOKING_STATES.CHECKED_IN
      ? signTicketToken(booking.reference)
      : null
  };
}

export function createBookingService(
  repository,
  paymentGateway,
  clock = systemClock,
  seatService = null
) {
  if (
    !repository ||
    typeof repository.getTier !== "function" ||
    typeof repository.getEvent !== "function" ||
    typeof repository.getBookingByReference !== "function" ||
    typeof repository.createBookingWithSeatReservation !== "function" ||
    typeof repository.cancelBookingWithSeatRelease !== "function" ||
    typeof repository.cancelPaidBookingWithSeatRelease !== "function" ||
    typeof repository.saveBooking !== "function" ||
    typeof repository.getAllBookings !== "function" ||
    typeof repository.expireBookingWithSeatRelease !== "function" ||
    !paymentGateway ||
    typeof paymentGateway.charge !== "function" ||
    !clock ||
    typeof clock.now !== "function" ||
    (seatService && typeof seatService.offerFreedSeats !== "function")
  ) {
    throw new TypeError("A valid repository, payment gateway and clock are required");
  }

  async function presentBooking(booking) {
    const tier = await repository.getTier(booking.tierId);
    const event = await repository.getEvent(booking.eventId ?? tier?.eventId);

    return {
      ...toApiBooking(booking),
      eventTitle: event?.title ?? "Event unavailable",
      tierName: tier?.name ?? "Ticket"
    };
  }

  async function expireIfNeeded(booking) {
    const result = await repository.expireBookingWithSeatRelease(booking.id);
    if (result.expired) {
      throw new DomainError("The 7-minute booking hold has expired", "HOLD_EXPIRED");
    }
    return result.booking;
  }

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

      const booking = await repository.createBookingWithSeatReservation({
        tierId: bookingData.tierId,
        attendeeId,
        quantity: bookingData?.quantity,
        createdAt: clock.now().toISOString()
      });

      return presentBooking(booking);
    },

    async getMine(userId) {
      const attendeeId = requireUser(userId);
      const bookings = await repository.getAllBookings();

      const mine = bookings.filter((booking) => booking.attendeeId === attendeeId);
      const current = [];

      for (const booking of mine) {
        const result = await repository.expireBookingWithSeatRelease(booking.id);
        current.push(await presentBooking(result.booking));
      }

      return current;
    },

    async getMine(userId) {
      const attendeeId = requireUser(userId);
      const bookings = await repository.getAllBookings();

      const mine = bookings
        .filter((booking) => booking.attendeeId === attendeeId)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return Promise.all(mine.map(async (booking) => {
        const [event, tier] = await Promise.all([
          repository.getEvent(booking.eventId),
          repository.getTier(booking.tierId)
        ]);

        return {
          ...toApiBooking(booking),
          eventTitle: event?.title ?? "",
          tierName: tier?.name ?? ""
        };
      }));
    },

    async previewRefund(userId, reference) {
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

      let refundAmountCents = 0;

      if (booking.status === BOOKING_STATES.PAID) {
        const event = await repository.getEvent(booking.eventId);

        if (!event) {
          throw new DomainError("Event not found", "NOT_FOUND");
        }

        refundAmountCents = calculateRefund({
          amountCents: booking.totalCents,
          startsAt: event.date,
          now: clock.now()
        });
      }

      const percent = booking.totalCents > 0
        ? Math.floor(refundAmountCents * 100 / booking.totalCents)
        : 0;

      return {
        bookingId: booking.reference,
        refundKobo: refundAmountCents,
        percent,
        serverNow: clock.now().toISOString()
      };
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

      const currentBooking = await expireIfNeeded(booking);
      return presentBooking(currentBooking);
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

      await expireIfNeeded(booking);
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
      booking.transactionId = paymentResult.transactionId ?? null;

      await repository.saveBooking(booking);

      return presentBooking(booking);
    },

    async refundPreview(userId, reference) {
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

      if (![BOOKING_STATES.PENDING, BOOKING_STATES.PAID].includes(booking.status)) {
        throw new DomainError("This booking cannot be cancelled", "INVALID_STATE");
      }

      const event = await repository.getEvent(booking.eventId);
      if (!event) throw new DomainError("Event not found", "NOT_FOUND");

      const now = Date.now();
      const startsAt = Date.parse(event.date);
      if (!Number.isFinite(startsAt)) {
        throw new DomainError("Event start time is invalid", "INVALID_STATE");
      }

      if (startsAt <= now) {
        throw new DomainError("The event has already started", "EVENT_STARTED");
      }

      const remainingMs = startsAt - now;
      const percent = booking.status !== BOOKING_STATES.PAID
        ? 0
        : remainingMs >= 7 * 24 * 60 * 60 * 1000
          ? 100
          : remainingMs >= 2 * 24 * 60 * 60 * 1000
            ? 50
            : 0;

      return {
        bookingId: booking.reference,
        percent,
        refundKobo: Math.floor(booking.totalCents * percent / 100),
        serverNow: new Date(now).toISOString()
      };
    },

    async cancel(userId, reference, confirmRefundKobo) {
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

      const preview = await this.refundPreview(userId, reference);

      if (confirmRefundKobo !== preview.refundKobo) {
        throw new DomainError(
          "The refund amount has changed. Review the updated amount.",
          "REFUND_CHANGED"
        );
      }

      if (booking.status === BOOKING_STATES.PENDING) {
        const result = await repository.expireBookingWithSeatRelease(booking.id);
        if (result.expired) {
          throw new DomainError("The 7-minute booking hold has expired", "HOLD_EXPIRED");
        }
      }

      let refundTransactionId = null;

      if (booking.status === BOOKING_STATES.PAID && preview.refundKobo > 0) {
        if (!booking.transactionId) {
          throw new DomainError(
            "Original payment transaction was not found",
            "INVALID_STATE"
          );
        }

        if (typeof paymentGateway.refund !== "function") {
          throw new DomainError("Refund service is unavailable", "INVALID_STATE");
        }

        const refundResult = await paymentGateway.refund({
          transactionId: booking.transactionId,
          amountCents: preview.refundKobo
        });

        if (refundResult?.status !== "succeeded") {
          throw new DomainError("Mock refund failed", "REFUND_FAILED");
        }

        refundTransactionId = refundResult.refundId;
      }

      const cancelledBooking = await repository.cancelBookingWithSeatRelease(
        booking.id,
        {
          refundAmountCents: preview.refundKobo,
          refundTransactionId
        }
      );

      return presentBooking(cancelledBooking);
    }
  };
}