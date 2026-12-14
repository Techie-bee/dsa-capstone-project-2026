import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { newId, newReference } from "../src/domain/ids.js";

async function createTestEvent(repository, eventId, tierId) {
  await repository.saveEvent({
    id: eventId,
    organizerId: "demo-organizer",
    title: "Overselling Demonstration",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-03-15",
    status: "published"
  });

  await repository.saveTier({
    id: tierId,
    eventId,
    name: "Last Available Ticket",
    priceCents: 10000,
    capacity: 1,
    sold: 0
  });
}

async function demonstrateOldApproach() {
  const repository = createSqliteRepository(":memory:");

  try {
    const eventId = "old-demo-event";
    const tierId = "old-demo-tier";

    await createTestEvent(repository, eventId, tierId);

    console.log("\n=== BUILD 4: READ-CHECK-SAVE APPROACH ===");
    console.log("Starting 50 booking attempts...");
    console.log("Available seats: 1");

    let readyRequests = 0;
    let releaseRequests;

    const allRequestsReady = new Promise((resolve) => {
      releaseRequests = resolve;
    });

    const attempts = Array.from({ length: 50 }, async (_, index) => {
      // Step 1: Each request reads the available ticket.
      const tier = await repository.getTier(tierId);

      // Step 2: Each request checks its own copy.
      if (tier.seatsLeft < 1) {
        throw new Error("SOLD_OUT");
      }

      // Wait until all 50 requests have read the same availability.
      readyRequests += 1;

      if (readyRequests === 50) {
        releaseRequests();
      }

      await allRequestsReady;

      // Step 3: Each request updates its outdated copy.
      tier.sold += 1;
      tier.seatsLeft -= 1;

      // Step 4: Each request saves a booking.
      const booking = {
        id: newId(),
        reference: newReference(),
        eventId,
        tierId,
        attendeeId: `old-attendee-${index + 1}`,
        quantity: 1,
        unitPriceCents: tier.priceCents,
        totalCents: tier.priceCents,
        status: "pending",
        createdAt: new Date().toISOString()
      };

      await repository.saveTier(tier);
      await repository.saveBooking(booking);

      return booking;
    });

    const results = await Promise.allSettled(attempts);
    const bookings = await repository.getAllBookings();
    const tier = await repository.getTier(tierId);

    console.log("\n--- Results ---");
    console.log(`Total attempts: ${results.length}`);
    console.log(
      `Successful bookings: ${results.filter(
        (result) => result.status === "fulfilled"
      ).length}`
    );
    console.log(`Bookings recorded: ${bookings.length}`);
    console.log(`Seats sold according to tier: ${tier.sold}`);
    console.log(
      `Overselling: ${bookings.length > tier.capacity ? "YES" : "NO"}`
    );
  } finally {
    repository.close();
  }
}

async function demonstrateFixedApproach() {
  const repository = createSqliteRepository(":memory:");

  try {
    const eventId = "fixed-demo-event";
    const tierId = "fixed-demo-tier";

    await createTestEvent(repository, eventId, tierId);

    console.log("\n=== BUILD 5: ATOMIC SQL APPROACH ===");
    console.log("Starting 50 booking attempts...");
    console.log("Available seats: 1");

    const attempts = Array.from({ length: 50 }, (_, index) =>
      repository.createBookingWithSeatReservation({
        tierId,
        attendeeId: `fixed-attendee-${index + 1}`,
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

    const tier = await repository.getTier(tierId);

    console.log("\n--- Results ---");
    console.log(`Total attempts: ${results.length}`);
    console.log(`Successful bookings: ${successes.length}`);
    console.log(`Rejected bookings: ${failures.length}`);
    console.log(
      `SOLD_OUT responses: ${
        failures.filter((result) => result.reason.code === "SOLD_OUT").length
      }`
    );
    console.log(`Seats sold: ${tier.sold}`);
    console.log(`Seats remaining: ${tier.seatsLeft}`);
  } finally {
    repository.close();
  }
}

try {
  await demonstrateOldApproach();
  await demonstrateFixedApproach();
} catch (error) {
  console.error("Overselling demonstration failed:", error);
  process.exitCode = 1;
}