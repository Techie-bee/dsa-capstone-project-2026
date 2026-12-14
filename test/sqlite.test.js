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
