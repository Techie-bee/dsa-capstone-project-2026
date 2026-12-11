
import test from "node:test";
import assert from "node:assert/strict";

import { createSqliteRepository } from "../src/repositories/sqlite.js";

test("50 simultaneous booking attempts cannot oversell the last seat", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "event-1",
      organizerId: "organizer-1",
      title: "Lagos Tech Conference",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "tier-1",
      eventId: "event-1",
      name: "Regular",
      priceCents: 10000,
      capacity: 1,
      sold: 0
    });

    const attempts = Array.from({ length: 50 }, (_, index) =>
      repository.createBookingWithSeatReservation({
        tierId: "tier-1",
        attendeeId: `attendee-${index + 1}`,
        quantity: 1
      })
    );

    const results = await Promise.allSettled(attempts);

    const successes = results.filter(
      (result) => result.status === "fulfilled"
    );

    const failures = results.filter(
      (result) => result.status === "rejected"
    );

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 49);

    for (const failure of failures) {
      assert.equal(failure.reason.code, "SOLD_OUT");
    }

    const tier = await repository.getTier("tier-1");
    const bookings = await repository.getAllBookings();

    assert.equal(tier.sold, 1);
    assert.equal(tier.seatsLeft, 0);
    assert.equal(bookings.length, 1);
  } finally {
    repository.close();
  }
});
