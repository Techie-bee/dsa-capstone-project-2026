import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import { createClock } from "../src/lib/clock.js";
import { createMaintenanceJob } from "../src/jobs/maintenance.js";
import {
  createStore,
  createEvent,
  addTier,
  publishEvent
} from "../src/domain/inventory.js";

async function setup() {
  const repository = createMemoryRepository();
  const store = repository.getDomainStore();

  const event = createEvent(store, {
    title: "Waitlist Test Event",
    city: "Lagos",
    venue: "Test Venue",
    date: "2027-06-15"
  });

  const tier = addTier(store, event.id, {
    name: "General",
    priceCents: 5000,
    capacity: 1
  });

  publishEvent(store, event.id);

  const originalBooking = await repository.createBookingWithSeatReservation({
    tierId: tier.id,
    attendeeId: "original-buyer",
    quantity: 1,
    createdAt: new Date().toISOString()
  });

  const waitlistService = createWaitlistService(repository);

  return { repository, event, tier, originalBooking, waitlistService };
}

test("freed seat is automatically offered to the first attendee in FIFO order", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);
  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const firstEntries = await waitlistService.getMine("attendee-A");
  const secondEntries = await waitlistService.getMine("attendee-B");
  const savedTier = await repository.getTier(tier.id);

  assert.equal(firstEntries[0].id, first.id);
  assert.equal(firstEntries[0].status, "OFFERED");
  assert.equal(secondEntries[0].id, second.id);
  assert.equal(secondEntries[0].status, "WAITING");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("expired offer releases its seat and automatically promotes the next attendee", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);
  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const future = new Date(Date.now() + 3 * 60 * 1000).toISOString();

  await repository.getMyWaitlist("attendee-A", future);

  const firstEntries = await repository.getMyWaitlist("attendee-A", future);
  const secondEntries = await repository.getMyWaitlist("attendee-B", future);
  const savedTier = await repository.getTier(tier.id);

  assert.equal(firstEntries.find((entry) => entry.id === first.id).status, "EXPIRED");
  assert.equal(secondEntries.find((entry) => entry.id === second.id).status, "OFFERED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee cannot accept an expired offer after the next attendee is promoted", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);
  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const future = new Date(Date.now() + 3 * 60 * 1000).toISOString();
  await repository.getMyWaitlist("attendee-A", future);

  await assert.rejects(
    () => waitlistService.accept("attendee-A", first.id),
    (error) => error.code === "INVALID_STATE"
  );

  const firstEntries = await repository.getMyWaitlist("attendee-A");
  const secondEntries = await repository.getMyWaitlist("attendee-B");
  const savedTier = await repository.getTier(tier.id);

  assert.equal(firstEntries[0].status, "EXPIRED");
  assert.equal(secondEntries[0].status, "OFFERED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee can accept an active offer and receive a pending booking", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const booking = await waitlistService.accept("attendee-A", first.id);
  const savedBooking = await repository.getBooking(booking.id);
  const entries = await waitlistService.getMine("attendee-A");
  const savedTier = await repository.getTier(tier.id);

  assert.equal(booking.status, "pending");
  assert.equal(savedBooking.attendeeId, "attendee-A");
  assert.equal(entries[0].status, "ACCEPTED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee cannot accept another person's waitlist offer", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  await assert.rejects(
    () => waitlistService.accept("attendee-B", first.id),
    (error) => error.code === "FORBIDDEN"
  );

  const entries = await waitlistService.getMine("attendee-A");
  assert.equal(entries[0].status, "OFFERED");
});

test("declining an offer releases the seat and promotes the next attendee", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);
  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  await waitlistService.decline("attendee-A", first.id);

  const firstEntries = await waitlistService.getMine("attendee-A");
  const secondEntries = await waitlistService.getMine("attendee-B");
  const savedTier = await repository.getTier(tier.id);

  assert.equal(firstEntries[0].status, "DECLINED");
  assert.equal(secondEntries[0].status, "OFFERED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee can leave a waiting entry but cannot leave an offered entry", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);

  await assert.rejects(
    () => waitlistService.decline("attendee-A", first.id),
    (error) => error.code === "INVALID_STATE"
  );

  const cancelled = await waitlistService.leave("attendee-A", first.id);
  assert.equal(cancelled.status, "CANCELLED");

  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  await assert.rejects(
    () => waitlistService.leave("attendee-B", second.id),
    (error) => error.code === "INVALID_STATE"
  );
});


test("maintenance expires waitlist offers and promotes the next attendee only once", async () => {
  const { repository, event, tier, originalBooking, waitlistService } =
    await setup();

  const first = await waitlistService.join("attendee-A", event.id, tier.id);
  const second = await waitlistService.join("attendee-B", event.id, tier.id);

  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const future = new Date(Date.now() + 3 * 60 * 1000);
  const clock = createClock(future.toISOString());
  const runMaintenance = createMaintenanceJob(repository, { clock });

  const firstRun = await runMaintenance();

  let firstEntries = await repository.getMyWaitlist("attendee-A");
  let secondEntries = await repository.getMyWaitlist("attendee-B");
  let savedTier = await repository.getTier(tier.id);

  assert.equal(firstRun.expiredCount, 0);
  assert.equal(firstEntries.find((entry) => entry.id === first.id).status, "EXPIRED");
  assert.equal(secondEntries.find((entry) => entry.id === second.id).status, "OFFERED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);

  const secondRun = await runMaintenance();

  firstEntries = await repository.getMyWaitlist("attendee-A");
  secondEntries = await repository.getMyWaitlist("attendee-B");
  savedTier = await repository.getTier(tier.id);

  assert.equal(secondRun.expiredCount, 0);
  assert.equal(firstEntries.find((entry) => entry.id === first.id).status, "EXPIRED");
  assert.equal(secondEntries.find((entry) => entry.id === second.id).status, "OFFERED");
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});
