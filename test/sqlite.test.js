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

test("SQLite creates and retrieves user accounts", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    const user = {
      id: "user-1",
      email: "ORGANIZER@example.test",
      passwordHash: "test-password-hash",
      role: "organizer"
    };

    const createdUser = await repository.createUser(user);

    assert.equal(createdUser.email, "organizer@example.test");

    const userByEmail = await repository.getUserByEmail(
      "organizer@example.test"
    );

    assert.equal(userByEmail.id, "user-1");
    assert.equal(userByEmail.passwordHash, "test-password-hash");
    assert.equal(userByEmail.role, "organizer");

    const userById = await repository.getUserById("user-1");

    assert.equal(userById.email, "organizer@example.test");
    assert.equal(userById.role, "organizer");

    await assert.rejects(
      repository.createUser({
        ...user,
        id: "user-2"
      }),
      { code: "EMAIL_TAKEN" }
    );
  } finally {
    repository.close();
  }
});

test("SQLite migration preserves existing users and adds authentication fields", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");

  const directory = mkdtempSync(join(tmpdir(), "dsa-build-7-"));
  const databasePath = join(directory, "legacy.db");

  const oldDatabase = new DatabaseSync(databasePath);

  oldDatabase.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    INSERT INTO users (id) VALUES ('legacy-user');
  `);

  oldDatabase.close();

  const repository = createSqliteRepository(databasePath);

  try {
    const existingUser = await repository.getUserById("legacy-user");

    assert.equal(existingUser.id, "legacy-user");
    assert.equal(existingUser.role, "attendee");
    assert.equal(existingUser.email, null);
    assert.equal(existingUser.passwordHash, null);
  } finally {
    repository.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("SQLite waitlist offers seats in FIFO order, expires offers, and accepts the next offer", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "waitlist-event",
      organizerId: "organizer-1",
      title: "Waitlist Event",
      city: "Lagos",
      venue: "Test Venue",
      date: "2027-06-15",
      status: "published"
    });

    await repository.saveTier({
      id: "waitlist-tier",
      eventId: "waitlist-event",
      name: "General",
      priceCents: 5000,
      capacity: 1,
      sold: 1,
      held: 0
    });

    const first = await repository.joinWaitlist({
      tierId: "waitlist-tier",
      attendeeId: "attendee-A",
      joinedAt: "2026-12-15T10:00:00.000Z"
    });

    const second = await repository.joinWaitlist({
      tierId: "waitlist-tier",
      attendeeId: "attendee-B",
      joinedAt: "2026-12-15T10:01:00.000Z"
    });

    await assert.rejects(
      repository.joinWaitlist({
        tierId: "waitlist-tier",
        attendeeId: "attendee-A"
      }),
      { code: "ALREADY_ON_WAITLIST" }
    );

    const released = await repository.cancelBookingWithSeatRelease;
    assert.equal(typeof released, "function");

    await repository.saveTier({
      id: "waitlist-tier",
      eventId: "waitlist-event",
      name: "General",
      priceCents: 5000,
      capacity: 1,
      sold: 0,
      held: 0
    });

    const firstOffer = await repository.createWaitlistOffer(
      (await repository.getNextWaitlistEntry("waitlist-tier")).id,
      "2026-12-15T10:05:00.000Z"
    );

    assert.equal(firstOffer.id, first.id);
    assert.equal(firstOffer.status, "offered");
    assert.equal((await repository.getTier("waitlist-tier")).seatsLeft, 0);

    await assert.rejects(
      repository.createBookingWithSeatReservation({
        tierId: "waitlist-tier",
        attendeeId: "attendee-C",
        quantity: 1
      }),
      { code: "SOLD_OUT" }
    );

    const expired = await repository.expireWaitlistOffer(
      first.id,
      "2026-12-15T10:05:00.000Z"
    );

    assert.equal(expired.id, first.id);
    assert.equal((await repository.getWaitlistEntry(first.id)).status, "expired");

    const secondOffer = await repository.createWaitlistOffer(
      (await repository.getNextWaitlistEntry("waitlist-tier")).id,
      "2026-12-15T10:10:00.000Z"
    );

    assert.equal(secondOffer.id, second.id);
    assert.equal(secondOffer.status, "offered");

    const booking = await repository.acceptWaitlistOffer(second.id, {
      now: "2026-12-15T10:06:00.000Z",
      createdAt: "2026-12-15T10:06:00.000Z"
    });

    assert.equal(booking.status, "pending");
    assert.equal(booking.attendeeId, "attendee-B");
    assert.equal((await repository.getWaitlistEntry(second.id)).status, "accepted");

    const finalTier = await repository.getTier("waitlist-tier");
    assert.equal(finalTier.sold, 1);
    assert.equal(finalTier.held, 0);
    assert.equal(finalTier.seatsLeft, 0);
  } finally {
    repository.close();
  }
});
