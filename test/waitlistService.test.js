import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createClock } from "../src/lib/clock.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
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

  await repository.createBookingWithSeatReservation({
    tierId: tier.id,
    attendeeId: "original-buyer",
    quantity: 1,
    createdAt: "2026-12-15T10:00:00.000Z"
  });

  const clock = createClock("2026-12-15T10:01:00.000Z");
  const seatService = createSeatService(repository, {
    clock,
    offerDurationMs: 5 * 60 * 1000
  });
  const waitlistService = createWaitlistService(repository, seatService, {
    clock
  });

  return { repository, tier, clock, seatService, waitlistService };
}

test("freed seat is offered to the first waitlist attendee and held", async () => {
  const { repository, tier, clock, seatService, waitlistService } = await setup();

  const first = await waitlistService.join("attendee-A", { tierId: tier.id });
  await waitlistService.join("attendee-B", { tierId: tier.id });

  const originalBooking = [...repository.getDomainStore().bookings.values()][0];
  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const offer = await seatService.offerFreedSeats(tier.id);
  const savedTier = await repository.getTier(tier.id);

  assert.equal(offer.id, first.id);
  assert.equal(offer.status, "offered");
  assert.equal(savedTier.held, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("expired offer releases its seat and offers it to the next attendee", async () => {
  const { repository, tier, clock, seatService, waitlistService } = await setup();

  const first = await waitlistService.join("attendee-A", { tierId: tier.id });
  const second = await waitlistService.join("attendee-B", { tierId: tier.id });

  const originalBooking = [...repository.getDomainStore().bookings.values()][0];
  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const firstOffer = await seatService.offerFreedSeats(tier.id);
  assert.equal(firstOffer.id, first.id);

  clock.set("2026-12-15T10:06:00.000Z");

  const results = await seatService.processExpiredOffers();
  const nextOffer = await repository.getWaitlistEntry(second.id);
  const savedTier = await repository.getTier(tier.id);

  assert.equal(results.length, 1);
  assert.equal(nextOffer.status, "offered");
  assert.equal(savedTier.held, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee can accept an active offer and receive a pending booking", async () => {
  const { repository, tier, clock, seatService, waitlistService } = await setup();

  const first = await waitlistService.join("attendee-A", { tierId: tier.id });

  const originalBooking = [...repository.getDomainStore().bookings.values()][0];
  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  const offer = await seatService.offerFreedSeats(tier.id);
  assert.equal(offer.id, first.id);

  const booking = await waitlistService.accept("attendee-A", first.id);
  const savedEntry = await repository.getWaitlistEntry(first.id);
  const savedTier = await repository.getTier(tier.id);

  assert.equal(booking.status, "pending");
  assert.equal(booking.attendeeId, "attendee-A");
  assert.equal(savedEntry.status, "accepted");
  assert.equal(savedTier.held, 0);
  assert.equal(savedTier.sold, 1);
  assert.equal(savedTier.seatsLeft, 0);
});

test("attendee cannot accept another person's waitlist offer", async () => {
  const { repository, tier, seatService, waitlistService } = await setup();

  const first = await waitlistService.join("attendee-A", { tierId: tier.id });

  const originalBooking = [...repository.getDomainStore().bookings.values()][0];
  await repository.cancelBookingWithSeatRelease(originalBooking.id);
  await seatService.offerFreedSeats(tier.id);

  await assert.rejects(
    () => waitlistService.accept("attendee-B", first.id),
    (error) => error.code === "FORBIDDEN"
  );

  const savedEntry = await repository.getWaitlistEntry(first.id);
  assert.equal(savedEntry.status, "offered");
});

test("accepting an expired offer releases the seat and offers it to the next attendee", async () => {
  const { repository, tier, clock, seatService, waitlistService } = await setup();

  const first = await waitlistService.join("attendee-A", { tierId: tier.id });
  const second = await waitlistService.join("attendee-B", { tierId: tier.id });

  const originalBooking = [...repository.getDomainStore().bookings.values()][0];
  await repository.cancelBookingWithSeatRelease(originalBooking.id);

  await seatService.offerFreedSeats(tier.id);

  clock.set("2026-12-15T10:06:00.000Z");

  await assert.rejects(
    () => waitlistService.accept("attendee-A", first.id),
    (error) => error.code === "OFFER_EXPIRED"
  );

  const savedFirst = await repository.getWaitlistEntry(first.id);
  const savedSecond = await repository.getWaitlistEntry(second.id);
  const savedTier = await repository.getTier(tier.id);

  assert.equal(savedFirst.status, "expired");
  assert.equal(savedSecond.status, "offered");
  assert.equal(savedTier.held, 1);
  assert.equal(savedTier.seatsLeft, 0);
});
