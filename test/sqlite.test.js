import test from "node:test";
import assert from "node:assert/strict";

import { createSqliteRepository } from "../src/repositories/sqlite.js";

test("deleteTier removes a tier that has no bookings", async () => {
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
      capacity: 100,
      sold: 0
    });

    const result = await repository.deleteTier("tier-1");

    assert.equal(result, true);
    assert.equal(await repository.getTier("tier-1"), null);
  } finally {
    repository.close();
  }
});

test("deleteTier refuses to delete a tier with existing bookings", async () => {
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
      capacity: 100,
      sold: 0
    });

    await repository.createBookingWithSeatReservation({
      tierId: "tier-1",
      attendeeId: "attendee-1",
      quantity: 1
    });

    await assert.rejects(
      repository.deleteTier("tier-1"),
      { code: "INVALID_STATE" }
    );

    const tier = await repository.getTier("tier-1");

    assert.notEqual(tier, null);
    assert.equal(tier.sold, 1);
  } finally {
    repository.close();
  }
});
