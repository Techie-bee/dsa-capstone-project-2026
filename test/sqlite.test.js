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

test("deleteEvent removes an event and its ticket tiers", async () => {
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

    assert.equal(await repository.deleteEvent("event-1"), true);
    assert.equal(await repository.getEvent("event-1"), null);
    assert.deepEqual(await repository.getTiersForEvent("event-1"), []);
  } finally {
    repository.close();
  }
});

test("deleteEvent refuses to delete an event with existing bookings", async () => {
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
      repository.deleteEvent("event-1"),
      { code: "INVALID_STATE" }
    );

    assert.notEqual(await repository.getEvent("event-1"), null);
    assert.notEqual(await repository.getTier("tier-1"), null);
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

test("SQLite admits exactly one of two simultaneous check-in attempts", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "event-checkin",
      organizerId: "organizer-1",
      title: "Lagos Tech Conference",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "tier-checkin",
      eventId: "event-checkin",
      name: "Regular",
      priceCents: 10000,
      capacity: 10,
      sold: 0
    });

    const booking = await repository.createBookingWithSeatReservation({
      tierId: "tier-checkin",
      attendeeId: "attendee-1",
      quantity: 1
    });

    booking.status = "paid";
    await repository.saveBooking(booking);

    const results = await Promise.all([
      repository.checkInBooking(
        booking.reference,
        "event-checkin",
        "2026-12-15T10:00:00.000Z"
      ),
      repository.checkInBooking(
        booking.reference,
        "event-checkin",
        "2026-12-15T10:00:01.000Z"
      )
    ]);

    assert.equal(
      results.filter((result) => result.status === "checked_in").length,
      1
    );
    assert.equal(
      results.filter((result) => result.status === "duplicate").length,
      1
    );

    const savedBooking = await repository.getBookingByReference(
      booking.reference
    );

    assert.equal(savedBooking.status, "checked_in");
    assert.ok(savedBooking.checkedInAt);
  } finally {
    repository.close();
  }
});


test("SQLite expires pending bookings after seven minutes and releases seats only once", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "expiry-event",
      organizerId: "organizer-1",
      title: "Expiry Test Event",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "expiry-tier",
      eventId: "expiry-event",
      name: "Regular",
      priceCents: 10000,
      capacity: 10,
      sold: 0
    });

    const booking = await repository.createBookingWithSeatReservation({
      tierId: "expiry-tier",
      attendeeId: "attendee-1",
      quantity: 2
    });

    assert.equal((await repository.getTier("expiry-tier")).sold, 2);

    const expiryTime = new Date(
      Date.parse(booking.createdAt) + 7 * 60 * 1000 + 1
    ).toISOString();

    const result = await repository.expireBookingWithSeatRelease(
      booking.id,
      expiryTime
    );

    assert.equal(result.expired, true);
    assert.equal(result.booking.status, "cancelled");
    assert.equal(result.booking.cancelledAt, expiryTime);
    assert.equal((await repository.getTier("expiry-tier")).sold, 0);

    const repeatedResult = await repository.expireBookingWithSeatRelease(
      booking.id,
      expiryTime
    );

    assert.equal(repeatedResult.expired, false);
    assert.equal(repeatedResult.booking.status, "cancelled");
    assert.equal((await repository.getTier("expiry-tier")).sold, 0);
  } finally {
    repository.close();
  }
});

test("SQLite promotes a waitlisted attendee after cancellation and allows acceptance", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "waitlist-event-1",
      organizerId: "organizer-1",
      title: "SQLite Waitlist Event",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "waitlist-tier-1",
      eventId: "waitlist-event-1",
      name: "Regular",
      priceCents: 10000,
      capacity: 1,
      sold: 0
    });

    const booking = await repository.createBookingWithSeatReservation({
      tierId: "waitlist-tier-1",
      attendeeId: "attendee-first",
      quantity: 1
    });

    const entry = await repository.joinWaitlist({
      eventId: "waitlist-event-1",
      tierId: "waitlist-tier-1",
      attendeeId: "attendee-second"
    });

    assert.equal(entry.status, "waiting");
    assert.equal((await repository.getTier("waitlist-tier-1")).sold, 1);

    await repository.cancelBookingWithSeatRelease(booking.id);

    const entries = await repository.getMyWaitlist("attendee-second");

    assert.equal(entries.length, 1);
    assert.equal(entries[0].status, "OFFERED");
    assert.ok(entries[0].offer.expiresAt);
    assert.equal((await repository.getTier("waitlist-tier-1")).sold, 1);

    const acceptedBooking = await repository.acceptWaitlistOffer({
      entryId: entry.id,
      attendeeId: "attendee-second"
    });

    assert.equal(acceptedBooking.status, "pending");
    assert.equal(acceptedBooking.attendeeId, "attendee-second");
    assert.equal(acceptedBooking.tierId, "waitlist-tier-1");
    assert.equal(acceptedBooking.quantity, 1);

    assert.equal((await repository.getTier("waitlist-tier-1")).sold, 1);
  } finally {
    repository.close();
  }
});

test("SQLite declining a waitlist offer promotes the next attendee in FIFO order", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "waitlist-event-2",
      organizerId: "organizer-1",
      title: "SQLite Waitlist Decline Event",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "waitlist-tier-2",
      eventId: "waitlist-event-2",
      name: "Regular",
      priceCents: 10000,
      capacity: 1,
      sold: 0
    });

    const booking = await repository.createBookingWithSeatReservation({
      tierId: "waitlist-tier-2",
      attendeeId: "attendee-first",
      quantity: 1
    });

    const firstEntry = await repository.joinWaitlist({
      eventId: "waitlist-event-2",
      tierId: "waitlist-tier-2",
      attendeeId: "attendee-second"
    });

    const secondEntry = await repository.joinWaitlist({
      eventId: "waitlist-event-2",
      tierId: "waitlist-tier-2",
      attendeeId: "attendee-third"
    });

    await repository.cancelBookingWithSeatRelease(booking.id);

    const firstEntries = await repository.getMyWaitlist("attendee-second");

    assert.equal(firstEntries[0].id, firstEntry.id);
    assert.equal(firstEntries[0].status, "OFFERED");

    await repository.declineWaitlistOffer({
      entryId: firstEntry.id,
      attendeeId: "attendee-second"
    });

    const secondEntries = await repository.getMyWaitlist("attendee-third");

    assert.equal(secondEntries.length, 1);
    assert.equal(secondEntries[0].id, secondEntry.id);
    assert.equal(secondEntries[0].status, "OFFERED");
    assert.ok(secondEntries[0].offer.expiresAt);

    assert.equal((await repository.getTier("waitlist-tier-2")).sold, 1);
  } finally {
    repository.close();
  }
});

test("SQLite leaving a waiting entry cancels it without releasing a seat or promoting anyone", async () => {
  const repository = createSqliteRepository(":memory:");

  try {
    await repository.saveEvent({
      id: "waitlist-leave-event",
      organizerId: "organizer-1",
      title: "SQLite Waitlist Leave Event",
      city: "Lagos",
      venue: "Eko Hotel",
      date: "2027-03-15",
      status: "published"
    });

    await repository.saveTier({
      id: "waitlist-leave-tier",
      eventId: "waitlist-leave-event",
      name: "Regular",
      priceCents: 10000,
      capacity: 1,
      sold: 1
    });

    const firstEntry = await repository.joinWaitlist({
      eventId: "waitlist-leave-event",
      tierId: "waitlist-leave-tier",
      attendeeId: "attendee-leaving"
    });

    const secondEntry = await repository.joinWaitlist({
      eventId: "waitlist-leave-event",
      tierId: "waitlist-leave-tier",
      attendeeId: "attendee-staying"
    });

    const result = await repository.leaveWaitlist({
      entryId: firstEntry.id,
      attendeeId: "attendee-leaving"
    });

    assert.equal(result.status, "cancelled");

    const firstEntries = await repository.getMyWaitlist("attendee-leaving");
    assert.equal(firstEntries[0].status, "CANCELLED");

    const secondEntries = await repository.getMyWaitlist("attendee-staying");
    assert.equal(secondEntries[0].id, secondEntry.id);
    assert.equal(secondEntries[0].status, "WAITING");

    assert.equal((await repository.getTier("waitlist-leave-tier")).sold, 1);
  } finally {
    repository.close();
  }
});
