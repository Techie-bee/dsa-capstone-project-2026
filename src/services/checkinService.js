import { DomainError } from "../domain/errors.js";
import { verifyTicketToken } from "../lib/ticketToken.js";
import { requireRole } from "../http/guards.js";

export function createCheckinService(repository) {
  if (!repository || typeof repository.checkInBooking !== "function") {
    throw new TypeError("A repository with check-in support is required");
  }

  return {
    async checkIn(user, eventId, ticketToken, ticketReference, ticketId) {
      requireRole(user, "staff");

      if (typeof eventId !== "string" || !eventId.trim()) {
        throw new DomainError("Event ID is required", "VALIDATION");
      }

      const suppliedReferences = [ticketReference, ticketId].filter(
        (value) => typeof value === "string" && value.trim()
      );

      if (suppliedReferences.length > 1 || (ticketToken && suppliedReferences.length > 0)) {
        throw new DomainError("Provide only one QR token, ticket ID, or ticket reference", "VALIDATION");
      }

      let reference;

      if (suppliedReferences.length === 1) {
        reference = suppliedReferences[0].trim().toUpperCase();
      } else {
        const payload = verifyTicketToken(ticketToken);

        if (!payload) {
          throw new DomainError("Ticket code is invalid", "INVALID");
        }

        reference = payload.reference;
      }

      const result = await repository.checkInBooking(
        reference,
        eventId.trim(),
        new Date().toISOString()
      );

      if (result.status === "not_found") {
        throw new DomainError("Ticket code is invalid", "INVALID");
      }

      if (result.status === "wrong_event") {
        throw new DomainError("Ticket belongs to a different event", "WRONG_EVENT");
      }

      if (result.status === "duplicate") {
        throw new DomainError(
          `Ticket was already used at ${result.checkedInAt}`,
          "DUPLICATE"
        );
      }

      if (result.status === "cancelled") {
        throw new DomainError("Cancelled or refunded tickets cannot be used", "INVALID");
      }

      if (result.status === "invalid_state") {
        throw new DomainError("Booking is not eligible for check-in", "INVALID_STATE");
      }

      return {
        status: "checked_in",
        reference,
        checkedInAt: result.checkedInAt
      };
    }
  };
}
