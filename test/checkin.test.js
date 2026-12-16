import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createCheckinService } from "../src/services/checkinService.js";
import { signTicketToken } from "../src/lib/ticketToken.js";

process.env.TICKET_TOKEN_SECRET = "build-9-checkin-test-secret-that-is-long-enough-123456";

function fixture(status = "paid") {
  const repository = createMemoryRepository();
  const booking = {
    id: "booking-1",
    reference: "TICKET-123",
    eventId: "event-1",
    attendeeId: "attendee-1",
    status,
    checkedInAt: null
  };

  repository.getDomainStore().bookings.set(booking.id, booking);
  repository.getDomainStore().bookingsByReference.set(booking.reference, booking);

  return {
    service: createCheckinService(repository),
    staff: { id: "staff-1", role: "staff" },
    attendee: { id: "attendee-1", role: "attendee" },
    token: signTicketToken(booking.reference)
  };
}

test("staff can check in a paid booking", async () => {
  const { service, staff, token } = fixture();
  const result = await service.checkIn(staff, "event-1", token);

  assert.equal(result.status, "checked_in");
  assert.equal(result.reference, "TICKET-123");
  assert.equal(typeof result.checkedInAt, "string");
});

test("forged ticket tokens are rejected", async () => {
  const { service, staff, token } = fixture();
  const [payload, signature] = token.split(".");
  const forged = payload + "." + (signature[0] === "A" ? "B" : "A") + signature.slice(1);

  await assert.rejects(service.checkIn(staff, "event-1", forged), { code: "INVALID" });
});

test("tickets for another event are rejected", async () => {
  const { service, staff, token } = fixture();

  await assert.rejects(service.checkIn(staff, "event-2", token), {
    code: "WRONG_EVENT"
  });
});

test("duplicate scans are rejected and show the first check-in time", async () => {
  const { service, staff, token } = fixture();
  const first = await service.checkIn(staff, "event-1", token);

  await assert.rejects(
    service.checkIn(staff, "event-1", token),
    (error) => error.code === "DUPLICATE" &&
      error.message.includes(first.checkedInAt)
  );
});

test("cancelled and refunded bookings are rejected", async (t) => {
  for (const status of ["cancelled", "refunded"]) {
    await t.test(status, async () => {
      const { service, staff, token } = fixture(status);

      await assert.rejects(service.checkIn(staff, "event-1", token), {
        code: "INVALID"
      });
    });
  }
});

test("attendees cannot check in tickets", async () => {
  const { service, attendee, token } = fixture();

  await assert.rejects(service.checkIn(attendee, "event-1", token), {
    code: "FORBIDDEN"
  });
});

test("two simultaneous scans admit exactly one", async () => {
  const { service, staff, token } = fixture();

  const results = await Promise.allSettled([
    service.checkIn(staff, "event-1", token),
    service.checkIn(staff, "event-1", token)
  ]);

  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(results.filter((item) => item.status === "rejected").length, 1);
  assert.equal(results.find((item) => item.status === "rejected").reason.code, "DUPLICATE");
});


test("staff can check in a paid booking using its manual reference", async () => {
  const { service, staff } = fixture();
  const result = await service.checkIn(staff, "event-1", null, "TICKET-123");

  assert.equal(result.status, "checked_in");
  assert.equal(result.reference, "TICKET-123");
  assert.equal(typeof result.checkedInAt, "string");
});

test("manual ticket references are normalized to uppercase", async () => {
  const { service, staff } = fixture();
  const result = await service.checkIn(staff, "event-1", null, "  ticket-123  ");

  assert.equal(result.status, "checked_in");
  assert.equal(result.reference, "TICKET-123");
});

test("unknown manual ticket references are rejected", async () => {
  const { service, staff } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-1", null, "UNKNOWN-123"),
    { code: "INVALID" }
  );
});

test("manual references for another event are rejected", async () => {
  const { service, staff } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-2", null, "TICKET-123"),
    { code: "WRONG_EVENT" }
  );
});

test("manual check-in rejects unpaid bookings", async () => {
  const { service, staff } = fixture("pending");

  await assert.rejects(
    service.checkIn(staff, "event-1", null, "TICKET-123"),
    { code: "INVALID_STATE" }
  );
});

test("manual check-in rejects a booking that was already checked in", async () => {
  const { service, staff } = fixture();
  const first = await service.checkIn(staff, "event-1", null, "TICKET-123");

  await assert.rejects(
    service.checkIn(staff, "event-1", null, "TICKET-123"),
    (error) => error.code === "DUPLICATE" &&
      error.message.includes(first.checkedInAt)
  );
});

test("manual check-in rejects requests containing both credentials", async () => {
  const { service, staff, token } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-1", token, "TICKET-123"),
    { code: "VALIDATION" }
  );
});


test("staff can check in a paid booking using its ticket ID", async () => {
  const { service, staff } = fixture();
  const result = await service.checkIn(staff, "event-1", null, undefined, "TICKET-123");

  assert.equal(result.status, "checked_in");
  assert.equal(result.reference, "TICKET-123");
  assert.equal(typeof result.checkedInAt, "string");
});

test("ticket IDs are normalized to uppercase", async () => {
  const { service, staff } = fixture();
  const result = await service.checkIn(staff, "event-1", null, undefined, "  ticket-123  ");

  assert.equal(result.reference, "TICKET-123");
});

test("unknown ticket IDs are rejected", async () => {
  const { service, staff } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-1", null, undefined, "UNKNOWN-123"),
    { code: "INVALID" }
  );
});

test("ticket ID and booking reference cannot be supplied together", async () => {
  const { service, staff } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-1", null, "TICKET-123", "TICKET-123"),
    { code: "VALIDATION" }
  );
});

test("ticket ID and QR token cannot be supplied together", async () => {
  const { service, staff, token } = fixture();

  await assert.rejects(
    service.checkIn(staff, "event-1", token, undefined, "TICKET-123"),
    { code: "VALIDATION" }
  );
});
