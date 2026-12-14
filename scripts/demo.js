
import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  joinWaitlist
} from "../src/domain/inventory.js";

import { DomainError } from "../src/domain/errors.js";

// 1. Create the store.
const store = createStore();

// 2. Create an event.
const event = createEvent(store, {
  title: "Lagos Tech Conference",
  city: "Lagos",
  venue: "Eko Hotel",
  date: "2027-06-15"
});

console.log("\nEVENT CREATED");
console.log(`${event.title} at ${event.venue}`);

// 3. Create a ticket tier with 2 available seats.
const tier = addTier(store, event.id, {
  name: "General Admission",
  priceCents: 500000,
  capacity: 2
});

console.log("\nTICKET TIER CREATED");
console.log(`Available seats: ${tier.seatsLeft}`);

// 4. Sell all available tickets.
const booking = bookTickets(store, {
  tierId: tier.id,
  attendeeId: "David",
  quantity: 2
});

console.log("\nBOOKING SUCCESSFUL");
console.log(`Booking reference: ${booking.reference}`);
console.log(`Tickets booked: ${booking.quantity}`);
console.log(`Seats remaining: ${tier.seatsLeft}`);

// 5. Attempt another booking after the tickets sell out.
console.log("\nATTEMPTING ANOTHER BOOKING");

try {
  bookTickets(store, {
    tierId: tier.id,
    attendeeId: "Grace",
    quantity: 1
  });
} catch (error) {
  if (error instanceof DomainError) {
    console.log(`Booking rejected: ${error.code}`);
  } else {
    throw error;
  }
}

// 6. Two people join the waitlist.
const firstPerson = joinWaitlist(
  store,
  tier.id,
  "Grace"
);

const secondPerson = joinWaitlist(
  store,
  tier.id,
  "Daniel"
);

console.log("\nWAITLIST");
console.log(`First in line: ${firstPerson.attendeeId}`);
console.log(`Second in line: ${secondPerson.attendeeId}`);

// 7. Cancel the original booking.
cancelBooking(store, booking.id);

console.log("\nBOOKING CANCELLED");
console.log(`Seats now available: ${tier.seatsLeft}`);

// 8. Identify the next person in the queue.
const queue = store.waitlists.get(tier.id);
const nextPerson = queue.peek();

console.log("\nNEXT PERSON IN LINE");
console.log(nextPerson.attendeeId);
