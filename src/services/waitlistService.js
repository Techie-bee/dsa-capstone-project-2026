import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";

export function createWaitlistService(repository, seatService, {
  clock = systemClock
} = {}) {
  if (
    !repository ||
    typeof repository.joinWaitlist !== "function" ||
    typeof repository.getWaitlistEntry !== "function" ||
    typeof repository.getWaitlistEntriesForAttendee !== "function" ||
    typeof repository.acceptWaitlistOffer !== "function" ||
    typeof repository.declineWaitlistOffer !== "function" ||
    !seatService ||
    typeof seatService.offerFreedSeats !== "function" ||
    typeof clock?.now !== "function"
  ) {
    throw new TypeError("A valid repository, seat service and clock are required");
  }

  function requireAttendee(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
      throw new DomainError("User identity is required", "UNAUTHENTICATED");
    }
    return userId.trim();
  }

  return {
    async join(userId, { tierId, quantity = 1 } = {}) {
      const attendeeId = requireAttendee(userId);
      if (
        typeof tierId !== "string" || !tierId.trim() ||
        !Number.isSafeInteger(quantity) || quantity < 1
      ) {
        throw new DomainError("A valid ticket tier and quantity are required", "VALIDATION");
      }
      return repository.joinWaitlist({
        tierId: tierId.trim(),
        attendeeId,
        quantity,
        joinedAt: clock.now().toISOString()
      });
    },

    async mine(userId) {
      return repository.getWaitlistEntriesForAttendee(requireAttendee(userId));
    },

    async accept(userId, entryId) {
      const attendeeId = requireAttendee(userId);
      const entry = await repository.getWaitlistEntry(entryId);
      if (!entry) throw new DomainError("Waitlist offer not found", "NOT_FOUND");
      if (entry.attendeeId !== attendeeId) {
        throw new DomainError("You are not allowed to accept this offer", "FORBIDDEN");
      }

      const now = clock.now().toISOString();
      try {
        return await repository.acceptWaitlistOffer(entryId, { now, createdAt: now });
      } catch (error) {
        if (error instanceof DomainError && error.code === "OFFER_EXPIRED") {
          await seatService.offerFreedSeats(entry.tierId);
        }
        throw error;
      }
    },

    async decline(userId, entryId) {
      const attendeeId = requireAttendee(userId);
      const entry = await repository.getWaitlistEntry(entryId);
      if (!entry) throw new DomainError("Waitlist offer not found", "NOT_FOUND");
      if (entry.attendeeId !== attendeeId) {
        throw new DomainError("You are not allowed to decline this offer", "FORBIDDEN");
      }
      await repository.declineWaitlistOffer(entryId);
      await seatService.offerFreedSeats(entry.tierId);
      return { ok: true };
    }
  };
}
