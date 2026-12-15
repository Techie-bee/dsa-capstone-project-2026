import { DomainError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents < 0
  ) {
    throw new DomainError("Amount must be whole cents", "VALIDATION");
  }

  const startTime = new Date(startsAt).getTime();
  const currentTime = new Date(now).getTime();

  if (
    Number.isNaN(startTime) ||
    Number.isNaN(currentTime)
  ) {
    throw new DomainError("Valid dates are required", "VALIDATION");
  }

  const timeUntilEvent = startTime - currentTime;

  if (timeUntilEvent <= 0) {
    throw new DomainError("The event has already started", "EVENT_STARTED");
  }

  if (timeUntilEvent >= 7 * DAY_MS) {
    return amountCents;
  }

  if (timeUntilEvent >= 2 * DAY_MS) {
    return Math.floor(amountCents * 0.5);
  }

  return 0;
}
