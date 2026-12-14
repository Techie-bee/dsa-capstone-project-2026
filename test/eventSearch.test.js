import test from "node:test";
import assert from "node:assert/strict";

import {
  filterEvents,
  sortEvents,
  searchEvents
} from "../src/domain/eventSearch.js";

import { DomainError } from "../src/domain/errors.js";

const events = [
  {
    id: "event-1",
    title: "Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-06-15",
    cheapestPriceCents: 500000,
    seatsLeft: 30
  },
  {
    id: "event-2",
    title: "Music Festival",
    city: "Abuja",
    venue: "City Arena",
    date: "2027-05-20",
    cheapestPriceCents: 300000,
    seatsLeft: 0
  },
  {
    id: "event-3",
    title: "Startup Summit",
    city: "Lagos",
    venue: "Landmark Centre",
    date: "2027-06-20",
    cheapestPriceCents: 700000,
    seatsLeft: 100
  },
  {
    id: "event-4",
    title: "Art Exhibition",
    city: "Ibadan",
    venue: "Arts Centre",
    date: "2027-06-15",
    cheapestPriceCents: null,
    seatsLeft: 0
  }
];

test("filterEvents searches titles without case sensitivity", () => {
  const result = filterEvents(events, { q: "TECH" });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1"]
  );
});

test("filterEvents searches venues", () => {
  const result = filterEvents(events, { q: "landmark" });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-3"]
  );
});

test("filterEvents matches cities without case sensitivity", () => {
  const result = filterEvents(events, { city: "lagos" });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1", "event-3"]
  );
});

test("filterEvents includes events within an inclusive date range", () => {
  const result = filterEvents(events, {
    from: "2027-06-15",
    to: "2027-06-20"
  });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1", "event-3", "event-4"]
  );
});

test("filterEvents includes the entire final date", () => {
  const eventsOnSameDay = [
    {
      id: "event-5",
      title: "Evening Concert",
      city: "Lagos",
      venue: "City Hall",
      date: "2027-06-20T23:59:00Z",
      cheapestPriceCents: 200000,
      seatsLeft: 10
    }
  ];

  const result = filterEvents(eventsOnSameDay, {
    to: "2027-06-20"
  });

  assert.equal(result.length, 1);
});

test("filterEvents filters by maximum ticket price", () => {
  const result = filterEvents(events, {
    maxPriceCents: 500000
  });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1", "event-2"]
  );
});

test("filterEvents excludes events without ticket prices", () => {
  const result = filterEvents(events, {
    maxPriceCents: 1000000
  });

  assert.equal(
    result.some((event) => event.id === "event-4"),
    false
  );
});

test("filterEvents returns only events with available seats", () => {
  const result = filterEvents(events, {
    onlyAvailable: true
  });

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1", "event-3"]
  );
});

test("sortEvents arranges events by earliest date first", () => {
  const result = sortEvents(events, "date");

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-2", "event-4", "event-1", "event-3"]
  );
});

test("sortEvents arranges events by cheapest price first", () => {
  const result = sortEvents(events, "price");

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-2", "event-1", "event-3", "event-4"]
  );
});

test("sortEvents arranges events by most available seats first", () => {
  const result = sortEvents(events, "availability");

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-3", "event-1", "event-4", "event-2"]
  );
});

test("searchEvents filters and sorts events together", () => {
  const result = searchEvents(
    events,
    { city: "Lagos", onlyAvailable: true },
    "price"
  );

  assert.deepEqual(
    result.map((event) => event.id),
    ["event-1", "event-3"]
  );
});

test("searchEvents returns an empty array when nothing matches", () => {
  const result = searchEvents(
    events,
    { city: "Kano" },
    "date"
  );

  assert.deepEqual(result, []);
});

test("filterEvents does not change the original event list", () => {
  const original = structuredClone(events);

  filterEvents(events, { city: "Lagos" });

  assert.deepEqual(events, original);
});

test("sortEvents does not change the original event list", () => {
  const original = structuredClone(events);

  sortEvents(events, "price");

  assert.deepEqual(events, original);
});

test("filterEvents rejects an invalid start date", () => {
  assert.throws(
    () => filterEvents(events, { from: "2027-02-30" }),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("filterEvents rejects an invalid end date", () => {
  assert.throws(
    () => filterEvents(events, { to: "not-a-date" }),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("filterEvents rejects a non-integer maximum price", () => {
  assert.throws(
    () => filterEvents(events, { maxPriceCents: 500.5 }),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

test("sortEvents rejects an unknown sorting option", () => {
  assert.throws(
    () => sortEvents(events, "popularity"),
    (error) => error instanceof DomainError &&
      error.code === "VALIDATION"
  );
});

