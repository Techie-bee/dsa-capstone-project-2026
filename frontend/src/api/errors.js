export class ApiError extends Error {
  constructor(code, message, details) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

const MESSAGES = {
  SOLD_OUT: 'That ticket type just sold out. Join the waitlist to get the next free seat.',
  NOT_SOLD_OUT: 'Seats are still available. Book them instead of joining the waitlist.',
  ALREADY_BOOKED: 'You already have a booking for this event.',
  ALREADY_ON_WAITLIST: 'You are already on this waitlist.',
  BOOKING_EXPIRED: 'Your hold expired and the seats were released. Start a new booking.',
  PAYMENT_DECLINED: 'The card was declined. Check the details or try another card.',
  INVALID_CARD: 'Enter a 16-digit card number.',
  INVALID_QUANTITY: 'Choose between 1 and 10 tickets.',
  OFFER_EXPIRED: 'That waitlist offer ran out of time and passed to the next person.',
  ALREADY_CANCELLED: 'This booking is already cancelled.',
  NOT_CANCELLABLE: 'This booking can no longer be cancelled.',
  REFUND_CHANGED: 'The refund amount changed. Review the new amount and confirm again.',
  UNAUTHENTICATED: 'Log in to continue.',
  FORBIDDEN: "Your account can't open that.",
  INVALID_CREDENTIALS: 'Email or password is wrong.',
  EMAIL_TAKEN: 'An account with that email already exists.',
  NETWORK: "Can't reach the server. Check your connection and try again.",
  NOT_FOUND: "We couldn't find that.",
};

export const messageFor = (e) => MESSAGES[e?.code] ?? e?.message ?? 'Something went wrong. Try again.';
