import { systemClock } from "../lib/clock.js";

export const DEFAULT_OFFER_DURATION_MS = 5 * 60 * 1000;

export function createSeatService(repository, {
  clock = systemClock,
  offerDurationMs = DEFAULT_OFFER_DURATION_MS
} = {}) {
  if (
    !repository ||
    typeof repository.getNextWaitlistEntry !== "function" ||
    typeof repository.createWaitlistOffer !== "function" ||
    typeof repository.getExpiredWaitlistOffers !== "function" ||
    typeof repository.expireWaitlistOffer !== "function" ||
    !clock ||
    typeof clock.now !== "function" ||
    !Number.isSafeInteger(offerDurationMs) ||
    offerDurationMs <= 0
  ) {
    throw new TypeError("A valid repository, clock and offer duration are required");
  }

  async function offerNext(tierId) {
    const entry = await repository.getNextWaitlistEntry(tierId);
    if (!entry) return null;

    const expiresAt = new Date(
      clock.now().getTime() + offerDurationMs
    ).toISOString();

    return repository.createWaitlistOffer(entry.id, expiresAt);
  }

  return {
    async offerFreedSeats(tierId) {
      return offerNext(tierId);
    },

    async processExpiredOffers() {
      const now = clock.now().toISOString();
      const expiredOffers = await repository.getExpiredWaitlistOffers(now);
      const results = [];

      for (const offer of expiredOffers) {
        const expired = await repository.expireWaitlistOffer(offer.id, now);
        if (!expired) continue;

        const nextOffer = await offerNext(expired.tierId);
        results.push({ expired, nextOffer });
      }

      return results;
    }
  };
}
