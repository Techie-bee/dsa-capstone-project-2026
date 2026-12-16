import { DomainError } from "../domain/errors.js";

const HOLD_MS = 7 * 60 * 1000;

function requireUser(userId) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new DomainError("User identity is required", "UNAUTHENTICATED");
  }

  return userId.trim();
}

function requireEntryId(entryId) {
  if (typeof entryId !== "string" || !entryId.trim()) {
    throw new DomainError("A waitlist entry ID is required", "VALIDATION");
  }

  return entryId.trim();
}

export function createWaitlistService(repository) {
  if (
    !repository ||
    typeof repository.joinWaitlist !== "function" ||
    typeof repository.getMyWaitlist !== "function" ||
    typeof repository.acceptWaitlistOffer !== "function" ||
    typeof repository.declineWaitlistOffer !== "function" ||
    typeof repository.leaveWaitlist !== "function" ||
    typeof repository.getTier !== "function" ||
    typeof repository.getEvent !== "function"
  ) {
    throw new TypeError("A repository with waitlist operations is required");
  }

  return {
    async join(userId, eventId, tierId) {
      const attendeeId = requireUser(userId);

      if (typeof eventId !== "string" || !eventId.trim()) {
        throw new DomainError("An event ID is required", "VALIDATION");
      }

      if (typeof tierId !== "string" || !tierId.trim()) {
        throw new DomainError("A ticket tier ID is required", "VALIDATION");
      }

      const entry = await repository.joinWaitlist({
        eventId: eventId.trim(),
        tierId: tierId.trim(),
        attendeeId,
        now: new Date().toISOString()
      });

      return {
        id: entry.id,
        eventId: entry.eventId,
        tierId: entry.tierId,
        status: String(entry.status).toUpperCase(),
        joinedAt: entry.joinedAt
      };
    },

    async getMine(userId) {
      const attendeeId = requireUser(userId);
      return repository.getMyWaitlist(
        attendeeId,
        new Date().toISOString()
      );
    },

    async accept(userId, entryId) {
      const attendeeId = requireUser(userId);

      const booking = await repository.acceptWaitlistOffer({
        entryId: requireEntryId(entryId),
        attendeeId,
        now: new Date().toISOString()
      });

      const tier = await repository.getTier(booking.tierId);
      const event = await repository.getEvent(
        booking.eventId ?? tier?.eventId
      );

      return {
        id: booking.id,
        reference: booking.reference,
        eventId: booking.eventId ?? tier?.eventId,
        tierId: booking.tierId,
        quantity: booking.quantity,
        amountCents: booking.totalCents,
        refundKobo: booking.refundAmountCents ?? 0,
        status: booking.status,
        createdAt: booking.createdAt,
        expiresAt: new Date(
          Date.parse(booking.createdAt) + HOLD_MS
        ).toISOString(),
        serverNow: new Date().toISOString(),
        paidAt: booking.paidAt ?? null,
        cancelledAt: booking.cancelledAt ?? null,
        ticketToken: null,
        eventTitle: event?.title ?? "Event unavailable",
        tierName: tier?.name ?? "Ticket"
      };
    },

    async decline(userId, entryId) {
      const attendeeId = requireUser(userId);

      const entry = await repository.declineWaitlistOffer({
        entryId: requireEntryId(entryId),
        attendeeId,
        now: new Date().toISOString()
      });

      return {
        id: entry.id,
        eventId: entry.eventId ?? entry.event_id,
        tierId: entry.tierId ?? entry.tier_id,
        status: String(entry.status).toUpperCase(),
        joinedAt: entry.joinedAt ?? entry.joined_at
      };
    },

    async leave(userId, entryId) {
      const attendeeId = requireUser(userId);

      const entry = await repository.leaveWaitlist({
        entryId: requireEntryId(entryId),
        attendeeId,
        now: new Date().toISOString()
      });

      return {
        id: entry.id,
        eventId: entry.eventId ?? entry.event_id,
        tierId: entry.tierId ?? entry.tier_id,
        status: String(entry.status).toUpperCase(),
        joinedAt: entry.joinedAt ?? entry.joined_at
      };
    }
  };
}
