import test from "node:test";
import assert from "node:assert/strict";

import {
  BOOKING_STATES,
  canTransition,
  assertTransition
} from "../src/domain/bookingStateMachine.js";

const allowedTransitions = [
  ["pending", "paid"],
  ["pending", "cancelled"],
  ["paid", "checked_in"],
  ["paid", "refunded"],
  ["paid", "cancelled"]
];

const states = Object.values(BOOKING_STATES);

test("BOOKING_STATES contains all five booking states", () => {
  assert.deepEqual(states, [
    "pending",
    "paid",
    "cancelled",
    "refunded",
    "checked_in"
  ]);
});

test("canTransition accepts every allowed movement", () => {
  for (const [from, to] of allowedTransitions) {
    assert.equal(canTransition(from, to), true);
  }
});

test("assertTransition accepts every allowed movement", () => {
  for (const [from, to] of allowedTransitions) {
    assert.equal(assertTransition(from, to), true);
  }
});

test("canTransition rejects every forbidden movement", () => {
  for (const from of states) {
    for (const to of states) {
      const isAllowed = allowedTransitions.some(
        ([allowedFrom, allowedTo]) =>
          allowedFrom === from && allowedTo === to
      );

      if (!isAllowed) {
        assert.equal(canTransition(from, to), false);
      }
    }
  }
});

test("assertTransition throws INVALID_TRANSITION for forbidden movements", () => {
  for (const from of states) {
    for (const to of states) {
      const isAllowed = allowedTransitions.some(
        ([allowedFrom, allowedTo]) =>
          allowedFrom === from && allowedTo === to
      );

      if (!isAllowed) {
        assert.throws(
          () => assertTransition(from, to),
          (error) =>
            error.code === "INVALID_TRANSITION"
        );
      }
    }
  }
});

test("canTransition rejects unknown states", () => {
  assert.equal(canTransition("unknown", "paid"), false);
  assert.equal(canTransition("pending", "unknown"), false);
});

test("assertTransition rejects unknown states", () => {
  assert.throws(
    () => assertTransition("unknown", "paid"),
    (error) => error.code === "INVALID_TRANSITION"
  );
});
