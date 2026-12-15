import {
  assertTransition,
  BOOKING_STATES
} from "../domain/bookingStateMachine.js";

import { DomainError } from "../domain/errors.js";
import { calculateRefund } from "../domain/refundPolicy.js";
import { systemClock } from "../lib/clock.js";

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
    cancelledAt: booking.cancelledAt ?? null,
    refundedAmountCents: booking.refundedAmountCents ?? 0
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
    !paymentGateway ||
    typeof paymentGateway.charge !== "function" ||
    !clock ||
    typeof clock.now !== "function" ||
    (seatService && typeof seatService.offerFreedSeats !== "function")
  ) {
    throw new TypeError("A valid repository, payment gateway and clock are required");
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

      return toApiBooking(booking);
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

      if (booking.expiredAt) {
        throw new DomainError(
          "This booking has expired",
          "BOOKING_EXPIRED"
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
      booking.paidAt = clock.now().toISOString();
      booking.transactionId = paymentResult.transactionId;

      await repository.saveBooking(booking);

      return toApiBooking(booking);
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

      if (booking.status === BOOKING_STATES.PENDING) {
        const cancelledBooking =
          await repository.cancelBookingWithSeatRelease(booking.id);

        if (seatService) {
          await seatService.offerFreedSeats(cancelledBooking.tierId);
        }

        return toApiBooking(cancelledBooking);
      }

      if (booking.status !== BOOKING_STATES.PAID) {
        throw new DomainError(
          "This booking cannot be cancelled",
          "INVALID_STATE"
        );
      }

      const event = await repository.getEvent(booking.eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      const now = clock.now();

      const refundAmountCents = calculateRefund({
        amountCents: booking.totalCents,
        startsAt: event.date,
        now
      });

      if (
        confirmRefundKobo !== undefined &&
        confirmRefundKobo !== refundAmountCents
      ) {
        throw new DomainError(
          "The refund amount has changed. Please review it again.",
          "REFUND_CHANGED"
        );
      }

      const nextStatus = refundAmountCents > 0
        ? BOOKING_STATES.REFUNDED
        : BOOKING_STATES.CANCELLED;

      assertTransition(booking.status, nextStatus);

      let refundTransactionId = null;

      if (refundAmountCents > 0) {
        if (
          typeof paymentGateway.refund !== "function" ||
          !booking.transactionId
        ) {
          throw new DomainError(
            "Refund service or payment transaction is unavailable",
            "REFUND_FAILED"
          );
        }

        const refundResult = await paymentGateway.refund({
          transactionId: booking.transactionId,
          amountCents: refundAmountCents,
          idempotencyKey: booking.id
        });

        if (refundResult?.status !== "succeeded") {
          throw new DomainError(
            "Refund could not be processed",
            "REFUND_FAILED"
          );
        }

        refundTransactionId = refundResult.refundTransactionId;
      }

      const cancelledBooking =
        await repository.cancelPaidBookingWithSeatRelease(
          booking.id,
          {
            refundedAmountCents: refundAmountCents,
            refundTransactionId
          }
        );

      if (seatService) {
        await seatService.offerFreedSeats(cancelledBooking.tierId);
      }

      return toApiBooking(cancelledBooking);
    }
  };
}