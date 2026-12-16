import test from "node:test";
import assert from "node:assert/strict";

import { calculateRefund } from "../src/domain/refundPolicy.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-14T12:00:00.000Z");

function calculateAt(daysFromNow, amountCents = 10000) {
  return calculateRefund({
    amountCents,
    startsAt: new Date(now.getTime() + daysFromNow * DAY_MS),
    now
  });
}

test("Exactly 7 days before the event gives a 100% refund", () => {
  assert.equal(calculateAt(7), 10000);
});

test("6 days and 23 hours before the event gives a 50% refund", () => {
  assert.equal(calculateAt(6 + 23 / 24), 5000);
});

test("Exactly 2 days before the event gives a 50% refund", () => {
  assert.equal(calculateAt(2), 5000);
});

test("1 day and 23 hours before the event gives no refund", () => {
  assert.equal(calculateAt(1 + 23 / 24), 0);
});

test("Refund calculation rounds down to whole cents", () => {
  assert.equal(calculateAt(3, 10001), 5000);
});

test("An event that has already started throws EVENT_STARTED", () => {
  assert.throws(
    () => calculateAt(0),
    (error) => error.code === "EVENT_STARTED"
  );
});

test("A negative refund amount is rejected", () => {
  assert.throws(
    () => calculateAt(3, -100),
    (error) => error.code === "VALIDATION"
  );
});

test("A non-integer refund amount is rejected", () => {
  assert.throws(
    () => calculateAt(3, 100.5),
    (error) => error.code === "VALIDATION"
  );
});

test("Invalid event dates are rejected", () => {
  assert.throws(
    () => calculateRefund({
      amountCents: 10000,
      startsAt: "invalid-date",
      now
    }),
    (error) => error.code === "VALIDATION"
  );
});
