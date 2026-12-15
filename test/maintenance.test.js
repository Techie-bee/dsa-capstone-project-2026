import test from "node:test";
import assert from "node:assert/strict";

import {
  createStore,
  createEvent,
  addTier,
  publishEvent
} from "../src/domain/inventory.js";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createClock } from "../src/lib/clock.js";
import {
  createMaintenanceJob,
  DEFAULT_HOLD_DURATION_MS
} from "../src/jobs/maintenance.js";

async function createSetup() {
  const repository = createMemoryRepository();
  const store = repository.getDomainStore();

  const event = createEvent(store, {
    title: "Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-06-15"
  });

  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: 500000,
    capacity: 10
  });

  publishEvent(store, event.id);

  const createdAt = "2026-12-15T10:00:00.000Z";

  const booking = await repository.createBookingWithSeatReservation({
    tierId: tier.id,
    attendeeId: "attendee-001",
    quantity: 2,
    createdAt
  });

  const clock = createClock(createdAt);

  return { repository, tier, booking, clock };
}

test("pending booking remains active at 6 minutes and 59 seconds", async () => {
  const { repository, tier, booking, clock } = await createSetup();

  clock.set("2026-12-15T10:06:59.000Z");

  const expireBookings = createMaintenanceJob(repository, { clock });
  const result = await expireBookings();

  assert.equal(result.expiredCount, 0);
  assert.equal((await repository.getBooking(booking.id)).status, "pending");
  assert.equal(tier.sold, 2);
  assert.equal(tier.seatsLeft, 8);
});

test("pending booking expires at exactly 7 minutes and restores seats", async () => {
  const { repository, tier, booking, clock } = await createSetup();

  clock.set("2026-12-15T10:07:00.000Z");

  const expireBookings = createMaintenanceJob(repository, { clock });
  const result = await expireBookings();
  const savedBooking = await repository.getBooking(booking.id);

  assert.equal(DEFAULT_HOLD_DURATION_MS, 7 * 60 * 1000);
  assert.equal(result.expiredCount, 1);
  assert.equal(savedBooking.status, "cancelled");
  assert.equal(savedBooking.expiredAt, "2026-12-15T10:07:00.000Z");
  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
});

test("running expiry job twice does not release seats twice", async () => {
  const { repository, tier, clock } = await createSetup();

  clock.set("2026-12-15T10:07:00.000Z");

  const expireBookings = createMaintenanceJob(repository, { clock });

  const firstRun = await expireBookings();
  const secondRun = await expireBookings();

  assert.equal(firstRun.expiredCount, 1);
  assert.equal(secondRun.expiredCount, 0);
  assert.equal(tier.sold, 0);
  assert.equal(tier.seatsLeft, 10);
});

test("paid bookings are not expired", async () => {
  const { repository, tier, booking, clock } = await createSetup();

  booking.status = "paid";
  await repository.saveBooking(booking);

  clock.set("2026-12-15T10:07:00.000Z");

  const expireBookings = createMaintenanceJob(repository, { clock });
  const result = await expireBookings();
  const savedBooking = await repository.getBooking(booking.id);

  assert.equal(result.expiredCount, 0);
  assert.equal(savedBooking.status, "paid");
  assert.equal(savedBooking.expiredAt, null);
  assert.equal(tier.sold, 2);
  assert.equal(tier.seatsLeft, 8);
});
