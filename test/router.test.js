import test from "node:test";
import assert from "node:assert/strict";

import { Router } from "../src/http/router.js";

test("Router registers and matches a GET route", () => {
  const router = new Router();
  const handler = () => {};

  router.get("/health", handler);

  const result = router.match("GET", "/health");

  assert.equal(result.handler, handler);
  assert.deepEqual(result.params, {});
});

test("Router registers and matches a POST route", () => {
  const router = new Router();
  const handler = () => {};

  router.post("/api/bookings", handler);

  const result = router.match("POST", "/api/bookings");

  assert.equal(result.handler, handler);
  assert.deepEqual(result.params, {});
});

test("Router matches URL parameters", () => {
  const router = new Router();
  const handler = () => {};

  router.get("/api/events/:id", handler);

  const result = router.match("GET", "/api/events/123");

  assert.equal(result.handler, handler);
  assert.deepEqual(result.params, { id: "123" });
});

test("Router supports multiple URL parameters", () => {
  const router = new Router();
  const handler = () => {};

  router.get("/api/events/:eventId/bookings/:bookingId", handler);

  const result = router.match(
    "GET",
    "/api/events/event-1/bookings/booking-2"
  );

  assert.deepEqual(result.params, {
    eventId: "event-1",
    bookingId: "booking-2"
  });
});

test("Router matches HTTP methods without case sensitivity", () => {
  const router = new Router();
  const handler = () => {};

  router.get("/health", handler);

  const result = router.match("get", "/health");

  assert.equal(result.handler, handler);
});

test("Router rejects a request with the wrong HTTP method", () => {
  const router = new Router();

  router.get("/health", () => {});

  assert.equal(router.match("POST", "/health"), null);
});

test("Router rejects an unknown path", () => {
  const router = new Router();

  router.get("/health", () => {});

  assert.equal(router.match("GET", "/unknown"), null);
});

test("Router rejects paths with different segment counts", () => {
  const router = new Router();

  router.get("/api/events/:id", () => {});

  assert.equal(router.match("GET", "/api/events"), null);
});

test("Router validates route registration", () => {
  const router = new Router();

  assert.throws(() => router.add("", "/health", () => {}));
  assert.throws(() => router.add("GET", "health", () => {}));
  assert.throws(() => router.add("GET", "/health", "not a function"));
});
