import test from "node:test";
import assert from "node:assert/strict";

import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  findBookingByReference,
  joinWaitlist,
  publishEvent,
  unpublishEvent,
  listEventSummaries
} from "../src/domain/inventory.js";

import { DomainError } from "../src/domain/errors.js";

function createTestSetup(capacity = 10) {
  const store = createStore();

  const event = createEvent(store, {
    title: "Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-06-15"
  });

  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: 500000,
    capacity
  });

  return { store, event, tier };
}

test("createEvent creates an event with draft status", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-06-15"
  });

  assert.equal(event.status, "draft");
  assert.equal(event.title, "Tech Conference");
  assert.equal(store.events.size, 1);
});

test("createEvent rejects missing information", () => {
  const store = createStore();

  assert.throws(
    () => createEvent(store, {
      title: "",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-06-15"
    }),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );

  assert.equal(store.events.size, 0);
});

test("createEvent rejects an impossible date", () => {
  const store = createStore();

  assert.throws(
    () => createEvent(store, {
      title: "Tech Conference",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-02-30"
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(store.events.size, 0);
});

test("addTier creates a ticket tier with all seats available", () => {
  const { store, tier } = createTestSetup(100);

  assert.equal(tier.capacity, 100);
  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 100);
  assert.equal(store.tiers.size, 1);
});

test("addTier rejects an invalid price", () => {
  const { store, event } = createTestSetup();

  assert.throws(
    () => addTier(store, event.id, {
      name: "VIP",
      priceCents: 500.5,
      capacity: 20
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(store.tiers.size, 1);
});

test("addTier rejects an unknown event", () => {
  const store = createStore();

  assert.throws(
    () => addTier(store, "unknown-event", {
      name: "VIP",
      priceCents: 500000,
      capacity: 20
    }),
    (error) => error.code === "NOT_FOUND"
  );
});

test("bookTickets creates a booking and updates inventory", () => {
  const { store, tier } = createTestSetup(10);

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 3
  });

  assert.equal(booking.quantity, 3);
  assert.equal(booking.totalCents, 1500000);
  assert.equal(booking.status, "pending");
  assert.equal(tier.sold, 3);
  assert.equal(tier.seatsLeft, 7);
});

test("bookTickets rejects a quantity greater than 10", () => {
  const { store, tier } = createTestSetup(20);

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-001",
      quantity: 11
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 20);
  assert.equal(store.bookings.size, 0);
});

test("bookTickets rejects a quantity of zero", () => {
  const { store, tier } = createTestSetup();

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-001",
      quantity: 0
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
});

test("bookTickets rejects insufficient inventory without changing anything", () => {
  const { store, tier } = createTestSetup(2);

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-001",
      quantity: 3
    }),
    (error) => error.code === "SOLD_OUT"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 2);
  assert.equal(store.bookings.size, 0);
});

test("bookTickets rejects an unknown ticket tier", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => bookTickets(store, {
      tierId: "unknown-tier",
      attendeeId: "attendee-001",
      quantity: 1
    }),
    (error) => error.code === "NOT_FOUND"
  );
});

test("cancelBooking releases the booked seats", () => {
  const { store, tier } = createTestSetup(10);

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 3
  });

  cancelBooking(store, booking.id);

  assert.equal(booking.status, "cancelled");
  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
});

test("cancelBooking rejects a second cancellation", () => {
  const { store, tier } = createTestSetup(10);

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 3
  });

  cancelBooking(store, booking.id);

  assert.throws(
    () => cancelBooking(store, booking.id),
    (error) => error.code === "INVALID_STATE"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
});

test("cancelBooking rejects an unknown booking", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => cancelBooking(store, "unknown-booking"),
    (error) => error.code === "NOT_FOUND"
  );
});

test("findBookingByReference finds a booking using its reference", () => {
  const { store, tier } = createTestSetup();

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 2
  });

  const foundBooking = findBookingByReference(
    store,
    booking.reference
  );

  assert.equal(foundBooking.id, booking.id);
});

test("findBookingByReference accepts lowercase references", () => {
  const { store, tier } = createTestSetup();

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 1
  });

  const foundBooking = findBookingByReference(
    store,
    booking.reference.toLowerCase()
  );

  assert.equal(foundBooking.id, booking.id);
});

test("findBookingByReference rejects an unknown reference", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => findBookingByReference(store, "UNKNOWN1"),
    (error) => error.code === "NOT_FOUND"
  );
});

test("findBookingByReference rejects an empty reference", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => findBookingByReference(store, ""),
    (error) => error.code === "VALIDATION"
  );
});

test("joinWaitlist rejects joining when tickets are still available", () => {
  const { store, tier } = createTestSetup(10);

  assert.throws(
    () => joinWaitlist(store, tier.id, "attendee-001"),
    (error) => error.code === "NOT_SOLD_OUT"
  );

  assert.equal(store.waitlists.size, 0);
});

test("joinWaitlist adds people to the queue in FIFO order", () => {
  const { store, tier } = createTestSetup(2);

  // Sell all available tickets.
  bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 2
  });

  // Add two people to the waitlist.
  const first = joinWaitlist(store, tier.id, "attendee-002");
  const second = joinWaitlist(store, tier.id, "attendee-003");

  const queue = store.waitlists.get(tier.id);

  assert.equal(queue.size, 2);
  assert.equal(queue.dequeue().attendeeId, first.attendeeId);
  assert.equal(queue.dequeue().attendeeId, second.attendeeId);
  assert.equal(queue.size, 0);
});

test("joinWaitlist rejects the same attendee joining twice", () => {
  const { store, tier } = createTestSetup(1);

  bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 1
  });

  joinWaitlist(store, tier.id, "attendee-002");

  assert.throws(
    () => joinWaitlist(store, tier.id, "attendee-002"),
    (error) => error.code === "ALREADY_ON_WAITLIST"
  );

  assert.equal(store.waitlists.get(tier.id).size, 1);
});

test("joinWaitlist rejects an unknown ticket tier", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => joinWaitlist(store, "unknown-tier", "attendee-001"),
    (error) => error.code === "NOT_FOUND"
  );
});

test("joinWaitlist rejects an empty attendee ID", () => {
  const { store, tier } = createTestSetup(1);

  bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 1
  });

  assert.throws(
    () => joinWaitlist(store, tier.id, ""),
    (error) => error.code === "VALIDATION"
  );
});

test("createEvent rejects null input with VALIDATION", () => {
  const store = createStore();

  assert.throws(
    () => createEvent(store, null),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("addTier rejects null input with VALIDATION", () => {
  const { store, event } = createTestSetup();

  assert.throws(
    () => addTier(store, event.id, null),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("bookTickets rejects null input with VALIDATION", () => {
  const { store } = createTestSetup();

  assert.throws(
    () => bookTickets(store, null),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("createEvent rejects an invalid store", () => {
  assert.throws(
    () => createEvent(null, {}),
    (error) => error.code === "VALIDATION"
  );
});

test("addTier rejects an invalid store", () => {
  assert.throws(
    () => addTier(null, "event-001", {}),
    (error) => error.code === "VALIDATION"
  );
});

test("bookTickets rejects an invalid store", () => {
  assert.throws(
    () => bookTickets(null, {}),
    (error) => error.code === "VALIDATION"
  );
});

test("cancelBooking rejects an invalid store", () => {
  assert.throws(
    () => cancelBooking(null, "booking-001"),
    (error) => error.code === "VALIDATION"
  );
});

test("findBookingByReference rejects an invalid store", () => {
  assert.throws(
    () => findBookingByReference(null, "BOOK1234"),
    (error) => error.code === "VALIDATION"
  );
});

test("joinWaitlist rejects an invalid store", () => {
  assert.throws(
    () => joinWaitlist(null, "tier-001", "attendee-001"),
    (error) => error.code === "VALIDATION"
  );
});

test("publishEvent publishes an event with a ticket tier", () => {
  const { store, event } = createTestSetup();

  const publishedEvent = publishEvent(store, event.id);

  assert.equal(publishedEvent.status, "published");

  const publicEvents = listEventSummaries(store);

  assert.equal(publicEvents.length, 1);
  assert.equal(publicEvents[0].id, event.id);
});

test("unpublishEvent hides an event from the public list", () => {
  const { store, event } = createTestSetup();

  publishEvent(store, event.id);
  const unpublishedEvent = unpublishEvent(store, event.id);

  assert.equal(unpublishedEvent.status, "draft");
  assert.equal(listEventSummaries(store).length, 0);
});

test("publishEvent rejects an event without ticket tiers", () => {
  const store = createStore();

  const event = createEvent(store, {
    title: "Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-06-15"
  });

  assert.throws(
    () => publishEvent(store, event.id),
    (error) => error instanceof DomainError &&
      error.code === "INVALID_STATE"
  );

  assert.equal(event.status, "draft");
  assert.equal(listEventSummaries(store).length, 0);
});

test("bookTickets sells 2 tickets from a published event with 3 seats", () => {
  const { store, event, tier } = createTestSetup(3);

  publishEvent(store, event.id);

  const booking = bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 2
  });

  assert.equal(booking.status, "pending");
  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalCents, 1000000);
  assert.equal(tier.sold, 2);
  assert.equal(tier.seatsLeft, 1);
});

test("bookTickets rejects booking 2 tickets when only 1 remains", () => {
  const { store, event, tier } = createTestSetup(3);

  publishEvent(store, event.id);

  bookTickets(store, {
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 2
  });

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-002",
      quantity: 2
    }),
    (error) => error.code === "SOLD_OUT"
  );

  assert.equal(tier.sold, 2);
  assert.equal(tier.seatsLeft, 1);
  assert.equal(store.bookings.size, 1);
});

test("bookTickets rejects a negative quantity", () => {
  const { store, tier } = createTestSetup();

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-001",
      quantity: -1
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
  assert.equal(store.bookings.size, 0);
});

test("bookTickets rejects a fractional quantity", () => {
  const { store, tier } = createTestSetup();

  assert.throws(
    () => bookTickets(store, {
      tierId: tier.id,
      attendeeId: "attendee-001",
      quantity: 1.5
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
  assert.equal(store.bookings.size, 0);
});

test("addTier rejects a capacity of zero", () => {
  const { store, event } = createTestSetup();

  assert.throws(
    () => addTier(store, event.id, {
      name: "VIP",
      priceCents: 500000,
      capacity: 0
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(store.tiers.size, 1);
});

test("addTier rejects a fractional capacity", () => {
  const { store, event } = createTestSetup();

  assert.throws(
    () => addTier(store, event.id, {
      name: "VIP",
      priceCents: 500000,
      capacity: 10.5
    }),
    (error) => error.code === "VALIDATION"
  );

  assert.equal(store.tiers.size, 1);
});