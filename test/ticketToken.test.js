import test from "node:test";
import assert from "node:assert/strict";
import {
  signTicketToken,
  verifyTicketToken
} from "../src/lib/ticketToken.js";

const originalSecret = process.env.TICKET_TOKEN_SECRET;
process.env.TICKET_TOKEN_SECRET =
  "build-9-ticket-test-secret-long-enough-123456";

test("A signed ticket token contains only its booking reference and issue time", () => {
  const token = signTicketToken("abc123");
  const payload = verifyTicketToken(token);

  assert.equal(payload.reference, "ABC123");
  assert.equal(Number.isInteger(payload.iat), true);
  assert.deepEqual(Object.keys(payload).sort(), ["iat", "reference"]);
});

test("A forged ticket token is rejected", () => {
  const token = signTicketToken("abc123");
  const forged = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");

  assert.equal(verifyTicketToken(forged), null);
});

test("Malformed ticket tokens are rejected", () => {
  assert.equal(verifyTicketToken("not-a-ticket-token"), null);
  assert.equal(verifyTicketToken(null), null);
});

test("Ticket signing rejects a missing or weak secret", () => {
  delete process.env.TICKET_TOKEN_SECRET;

  assert.throws(
    () => signTicketToken("abc123"),
    /TICKET_TOKEN_SECRET/
  );

  process.env.TICKET_TOKEN_SECRET = "too-short";

  assert.throws(
    () => signTicketToken("abc123"),
    /TICKET_TOKEN_SECRET/
  );

  process.env.TICKET_TOKEN_SECRET =
    "build-9-ticket-test-secret-long-enough-123456";
});

test.after(() => {
  if (originalSecret === undefined) {
    delete process.env.TICKET_TOKEN_SECRET;
  } else {
    process.env.TICKET_TOKEN_SECRET = originalSecret;
  }
});
