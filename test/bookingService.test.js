import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createBookingService } from "../src/services/bookingService.js";

process.env.TICKET_TOKEN_SECRET ||= "build-9-test-ticket-secret-that-is-long-enough-123456";

test("expired booking cannot be paid and its seats are released", async () => {
  const repository = createMemoryRepository();
  let paymentGatewayCalled = false;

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

  booking.createdAt = new Date(Date.now() - 7 * 60 * 1000 - 1000).toISOString();

  const service = createBookingService(repository, {
    async charge() {
      paymentGatewayCalled = true;
      return { status: "succeeded" };
    }
  });

  await assert.rejects(
    service.pay("attendee-1", booking.reference, "test-payment-token"),
    { code: "HOLD_EXPIRED" }
  );

  assert.equal(paymentGatewayCalled, false);
  assert.equal((await repository.getBookingByReference(booking.reference)).status, "cancelled");
  assert.equal((await repository.getTier("expiry-tier")).sold, 0);
});


const DAY_MS = 24 * 60 * 60 * 1000;

async function createPaidBooking(daysUntilEvent) {
  const repository = createMemoryRepository();
  let refundCalls = 0;

  await repository.saveEvent({
    id: "cancellation-event",
    organizerId: "organizer-1",
    title: "Cancellation Test Event",
    city: "Lagos",
    venue: "Eko Hotel",
    date: new Date(Date.now() + daysUntilEvent * DAY_MS).toISOString(),
    status: "published"
  });

  await repository.saveTier({
    id: "cancellation-tier",
    eventId: "cancellation-event",
    name: "Regular",
    priceCents: 10000,
    capacity: 10,
    sold: 0
  });

  const paymentGateway = {
    async charge() {
      return { status: "succeeded", transactionId: "mock_payment_123" };
    },
    async refund({ transactionId, amountCents }) {
      refundCalls += 1;
      return {
        status: "succeeded",
        refundId: "mock_refund_123",
        originalTransactionId: transactionId,
        amountCents
      };
    }
  };

  const service = createBookingService(repository, paymentGateway);
  const booking = await service.create("attendee-1", {
    tierId: "cancellation-tier",
    quantity: 1
  });

  await service.pay("attendee-1", booking.reference, "test-payment-token");

  return {
    repository,
    service,
    booking,
    getRefundCalls: () => refundCalls
  };
}

test("paid booking cancelled at least 7 days before the event receives a full mock refund", async () => {
  const context = await createPaidBooking(8);
  const preview = await context.service.refundPreview("attendee-1", context.booking.reference);

  assert.equal(preview.percent, 100);
  assert.equal(preview.refundKobo, 10000);

  const cancelled = await context.service.cancel(
    "attendee-1",
    context.booking.reference,
    preview.refundKobo
  );

  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refundKobo, 10000);
  assert.equal(context.getRefundCalls(), 1);

  const saved = await context.repository.getBookingByReference(context.booking.reference);
  assert.equal(saved.refundTransactionId, "mock_refund_123");
  assert.equal((await context.repository.getTier("cancellation-tier")).sold, 0);
});

test("paid booking cancelled between 2 and 7 days before the event receives a 50% mock refund", async () => {
  const context = await createPaidBooking(4);
  const preview = await context.service.refundPreview("attendee-1", context.booking.reference);

  assert.equal(preview.percent, 50);
  assert.equal(preview.refundKobo, 5000);

  const cancelled = await context.service.cancel(
    "attendee-1",
    context.booking.reference,
    preview.refundKobo
  );

  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refundKobo, 5000);
  assert.equal(context.getRefundCalls(), 1);
});

test("paid booking cancelled less than 2 days before the event receives no refund", async () => {
  const context = await createPaidBooking(1);
  const preview = await context.service.refundPreview("attendee-1", context.booking.reference);

  assert.equal(preview.percent, 0);
  assert.equal(preview.refundKobo, 0);

  const cancelled = await context.service.cancel(
    "attendee-1",
    context.booking.reference,
    preview.refundKobo
  );

  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refundKobo, 0);
  assert.equal(context.getRefundCalls(), 0);
});

test("cancellation is rejected after the event has started", async () => {
  const context = await createPaidBooking(4);

  await context.repository.saveEvent({
    id: "cancellation-event",
    organizerId: "organizer-1",
    title: "Cancellation Test Event",
    city: "Lagos",
    venue: "Eko Hotel",
    date: new Date(Date.now() - 1000).toISOString(),
    status: "published"
  });

  await assert.rejects(
    context.service.cancel("attendee-1", context.booking.reference, 5000),
    { code: "EVENT_STARTED" }
  );

  assert.equal(
    (await context.repository.getBookingByReference(context.booking.reference)).status,
    "paid"
  );
  assert.equal(context.getRefundCalls(), 0);
});

test("a booking cannot be cancelled twice", async () => {
  const context = await createPaidBooking(8);

  await context.service.cancel("attendee-1", context.booking.reference, 10000);

  await assert.rejects(
    context.service.cancel("attendee-1", context.booking.reference, 10000),
    { code: "INVALID_STATE" }
  );
});

test("a checked-in ticket cannot be cancelled", async () => {
  const context = await createPaidBooking(8);

  const checkIn = await context.repository.checkInBooking(
    context.booking.reference,
    "cancellation-event",
    new Date().toISOString()
  );

  assert.equal(checkIn.status, "checked_in");

  await assert.rejects(
    context.service.cancel("attendee-1", context.booking.reference, 10000),
    { code: "INVALID_STATE" }
  );
});
