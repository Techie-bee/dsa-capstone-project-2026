import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";

export const DEFAULT_HOLD_DURATION_MS = 7 * 60 * 1000;

export function createMaintenanceJob(
  repository,
  {
    clock = systemClock,
    holdDurationMs = DEFAULT_HOLD_DURATION_MS
  } = {}
) {
  if (
    !repository ||
    typeof repository.getAllBookings !== "function" ||
    typeof repository.cancelBookingWithSeatRelease !== "function" ||
    typeof repository.expireWaitlistOffers !== "function" ||
    !clock ||
    typeof clock.now !== "function" ||
    !Number.isSafeInteger(holdDurationMs) ||
    holdDurationMs <= 0
  ) {
    throw new TypeError("A valid repository, clock and hold duration are required");
  }

  return async function expirePendingBookings() {
    const now = clock.now();
    const nowMs = now.getTime();

    if (Number.isNaN(nowMs)) {
      throw new TypeError("The maintenance clock returned an invalid date");
    }

    await repository.expireWaitlistOffers(now.toISOString());

    const bookings = await repository.getAllBookings();
    const expiredBookings = [];

    for (const booking of bookings) {
      if (booking.status !== "pending") {
        continue;
      }

      const createdAtMs = new Date(booking.createdAt).getTime();

      if (Number.isNaN(createdAtMs)) {
        continue;
      }

      if (nowMs - createdAtMs < holdDurationMs) {
        continue;
      }

      try {
        const expiredBooking =
          await repository.cancelBookingWithSeatRelease(
            booking.id,
            {
              cancelledAt: now.toISOString(),
              expiredAt: now.toISOString()
            }
          );

        expiredBookings.push(expiredBooking);
      } catch (error) {
        if (
          error instanceof DomainError &&
          error.code === "INVALID_STATE"
        ) {
          continue;
        }

        throw error;
      }
    }

    return {
      expiredCount: expiredBookings.length,
      expiredBookings
    };
  };
}
