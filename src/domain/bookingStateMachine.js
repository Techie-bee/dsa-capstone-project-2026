import { DomainError } from "./errors.js";

// All the possible booking states.
export const BOOKING_STATES = Object.freeze({
  PENDING: "pending",
  PAID: "paid",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
  CHECKED_IN: "checked_in"
});

// The states a booking is allowed to move into.
const ALLOWED_TRANSITIONS = Object.freeze({
  [BOOKING_STATES.PENDING]: Object.freeze([
    BOOKING_STATES.PAID,
    BOOKING_STATES.CANCELLED
  ]),

  [BOOKING_STATES.PAID]: Object.freeze([
    BOOKING_STATES.CHECKED_IN,
    BOOKING_STATES.REFUNDED,
    BOOKING_STATES.CANCELLED
  ]),

  [BOOKING_STATES.CANCELLED]: Object.freeze([]),

  [BOOKING_STATES.REFUNDED]: Object.freeze([]),

  [BOOKING_STATES.CHECKED_IN]: Object.freeze([])
});

// Checks whether a movement between two states is allowed.
export function canTransition(from, to) {
  const allowedStates = ALLOWED_TRANSITIONS[from];

  if (!allowedStates) {
    return false;
  }

  return allowedStates.includes(to);
}

// Rejects a movement if it is not allowed.
export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new DomainError(
      `Cannot transition booking from "${from}" to "${to}"`,
      "INVALID_TRANSITION"
    );
  }

  return true;
}
