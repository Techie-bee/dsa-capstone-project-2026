
import test from "node:test";
import assert from "node:assert/strict";

import { createApp } from "../src/http/app.js";

process.env.JWT_SECRET ||= "build-7-test-secret-that-is-long-enough-123456";

const testTokens = new Map();

async function testFetch(url, options = {}) {
  const headers = { ...options.headers };
  const userId = headers["x-user-id"];

  if (userId) {
    const cacheKey = new URL(url).origin + ":" + userId;
    let token = testTokens.get(cacheKey);

    if (!token) {
      const role = userId.startsWith("organizer-")
        ? "organizer"
        : userId.startsWith("staff-")
          ? "staff"
          : "attendee";

      const signupResponse = await globalThis.fetch(
        new URL("/api/auth/signup", url),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: userId + "@example.test",
            password: "test-password-123",
            role
          })
        }
      );

      const signupResult = await signupResponse.json();

      if (!signupResponse.ok) {
        throw new Error("Test account signup failed: " + JSON.stringify(signupResult));
      }

      token = signupResult.token;
      testTokens.set(cacheKey, token);
    }

    delete headers["x-user-id"];
    headers.Authorization = "Bearer " + token;
  }

  return globalThis.fetch(url, { ...options, headers });
}

// Start the API server on a temporary available port.
async function startServer(options = {}) {
  const server = createApp(options);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return { server, baseUrl };
}

// Close the server after each test.
async function stopServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}


test("POST /api/events creates a draft event", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const body = await response.json();

    assert.equal(response.status, 201);
    assert.ok(body.id);
    assert.equal(body.title, "Lagos Tech Meetup");
    assert.equal(body.city, "Lagos");
    assert.equal(body.venue, "Landmark Centre");
    assert.equal(body.status, "draft");
    assert.equal(body.tierCount, 0);
    assert.equal(body.startsAt, "2027-03-15T17:00:00Z");
  } finally {
    await stopServer(server);
  }
});


test("POST /api/events/:id/tiers adds a ticket tier", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    assert.equal(tierResponse.status, 201);
    assert.ok(tier.id);
    assert.equal(tier.eventId, event.id);
    assert.equal(tier.name, "General Admission");
    assert.equal(tier.priceCents, 500000);
    assert.equal(tier.capacity, 100);
    assert.equal(tier.sold, 0);
    assert.equal(tier.seatsLeft, 100);
  } finally {
    await stopServer(server);
  }
});


test("POST /api/events/:id/publish publishes an event", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        name: "General Admission",
        priceCents: 500000,
        capacity: 100
      })
    });

    const publishResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      {
        method: "POST",
        headers: {
          "x-user-id": "organizer-1"
        }
      }
    );

    const publishedEvent = await publishResponse.json();

    assert.equal(publishResponse.status, 200);
    assert.equal(publishedEvent.id, event.id);
    assert.equal(publishedEvent.status, "published");
    assert.equal(publishedEvent.tierCount, 1);
  } finally {
    await stopServer(server);
  }
});


test("GET /api/events returns published events", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        name: "General Admission",
        priceCents: 500000,
        capacity: 100
      })
    });

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const response = await testFetch(
      `${baseUrl}/api/events?city=Lagos`
    );

   const result = await response.json();
   const events = result.events;

    assert.equal(response.status, 200);
    assert.equal(events.length, 1);
    assert.equal(events[0].id, event.id);
    assert.equal(events[0].title, "Lagos Tech Meetup");
    assert.equal(events[0].tierCount, 1);
    assert.equal(events[0].minPriceCents, 500000);
    assert.equal("tiers" in events[0], false);
  } finally {
    await stopServer(server);
  }
});

test("GET /api/events/:id returns event details and tiers", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        name: "General Admission",
        priceCents: 500000,
        capacity: 100
      })
    });

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const response = await testFetch(
      `${baseUrl}/api/events/${event.id}`
    );

    const details = await response.json();

    assert.equal(response.status, 200);
    assert.equal(details.id, event.id);
    assert.equal(details.title, "Lagos Tech Meetup");
    assert.equal(details.venue, "Landmark Centre");
    assert.equal(details.tierCount, 1);
    assert.equal(details.tiers.length, 1);
    assert.equal(details.tiers[0].name, "General Admission");
    assert.equal(details.tiers[0].seatsLeft, 100);
  } finally {
    await stopServer(server);
  }
});

test("POST /api/bookings creates a pending booking", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const response = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await response.json();

    assert.equal(response.status, 201);
    assert.ok(booking.reference);
    assert.equal(booking.eventId, event.id);
    assert.equal(booking.tierId, tier.id);
    assert.equal(booking.quantity, 2);
    assert.equal(booking.amountCents, 1000000);
    assert.equal(booking.status, "pending");
  } finally {
    await stopServer(server);
  }
});

test("GET /api/bookings/:reference returns the attendee's booking", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const response = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const retrievedBooking = await response.json();

    assert.equal(response.status, 200);
    assert.equal(retrievedBooking.reference, booking.reference);
    assert.equal(retrievedBooking.eventId, event.id);
    assert.equal(retrievedBooking.quantity, 2);
    assert.equal(retrievedBooking.amountCents, 1000000);
    assert.equal(retrievedBooking.status, "pending");

const forbiddenResponse = await testFetch(
  `${baseUrl}/api/bookings/${booking.reference}`,
  {
    headers: {
      "x-user-id": "attendee-2"
    }
  }
);

const forbiddenResult = await forbiddenResponse.json();

assert.equal(forbiddenResponse.status, 403);
assert.equal(forbiddenResult.error.code, "FORBIDDEN");
  } finally {
    await stopServer(server);
  }
});

test("POST /api/bookings/:reference/pay completes a successful payment", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const response = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    const paidBooking = await response.json();

    assert.equal(response.status, 200);
    assert.equal(paidBooking.reference, booking.reference);
    assert.equal(paidBooking.status, "paid");
    assert.ok(paidBooking.paidAt);
  } finally {
    await stopServer(server);
  }
});

test("POST /api/bookings/:reference/pay keeps booking pending after decline", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const response = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_declined"
        })
      }
    );

    const error = await response.json();

    assert.equal(response.status, 402);
    assert.equal(error.error.code, "PAYMENT_DECLINED");

    const retrievalResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const retrievedBooking = await retrievalResponse.json();

    assert.equal(retrievedBooking.status, "pending");
    assert.equal(retrievedBooking.reference, booking.reference);
  } finally {
    await stopServer(server);
  }
});

test("An attendee can retry payment after a decline", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const declinedResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_declined"
        })
      }
    );

    assert.equal(declinedResponse.status, 402);

    const retryResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    const paidBooking = await retryResponse.json();

    assert.equal(retryResponse.status, 200);
    assert.equal(paidBooking.status, "paid");
    assert.equal(paidBooking.reference, booking.reference);
    assert.ok(paidBooking.paidAt);
  } finally {
    await stopServer(server);
  }
});

test("A paid booking cannot be charged a second time", async () => {
  let chargeCount = 0;

  const { server, baseUrl } = await startServer({
    paymentGateway: {
      async charge({ paymentToken, amountCents }) {
        chargeCount += 1;

        assert.equal(paymentToken, "tok_success");
        assert.ok(Number.isSafeInteger(amountCents));

        return {
          status: "succeeded",
          transactionId: "mock_test_transaction"
        };
      }
    }
  });

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const firstPayment = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    assert.equal(firstPayment.status, 200);

    const secondPayment = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    const error = await secondPayment.json();

    assert.equal(secondPayment.status, 409);
    assert.equal(error.error.code, "INVALID_TRANSITION");

    const retrievalResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const retrievedBooking = await retrievalResponse.json();

    assert.equal(retrievedBooking.status, "paid");
    assert.equal(chargeCount, 1);
  } finally {
    await stopServer(server);
  }
});

test("POST /api/bookings/:reference/cancel cancels a pending booking and restores seats", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 2
      })
    });

    const booking = await bookingResponse.json();

    const cancelResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      {
        method: "POST",
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const cancelledBooking = await cancelResponse.json();

    assert.equal(cancelResponse.status, 200);
    assert.equal(cancelledBooking.status, "cancelled");
    assert.ok(cancelledBooking.cancelledAt);

    const eventDetailsResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}`
    );

    const eventDetails = await eventDetailsResponse.json();

    assert.equal(eventDetails.tiers[0].seatsLeft, 100);
  } finally {
    await stopServer(server);
  }
});

test("A cancelled booking cannot be paid", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1
      })
    });

    const booking = await bookingResponse.json();

    await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      {
        method: "POST",
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const payResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    const paymentError = await payResponse.json();

    assert.equal(payResponse.status, 409);
    assert.equal(paymentError.error.code, "INVALID_TRANSITION");

    const retrievalResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const retrievedBooking = await retrievalResponse.json();

    assert.equal(retrievedBooking.status, "cancelled");
  } finally {
    await stopServer(server);
  }
});

test("A paid booking cannot be cancelled", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    const tier = await tierResponse.json();

    await testFetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "POST",
      headers: {
        "x-user-id": "organizer-1"
      }
    });

    const bookingResponse = await testFetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "attendee-1"
      },
      body: JSON.stringify({
        tierId: tier.id,
        quantity: 1
      })
    });

    const booking = await bookingResponse.json();

    await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "attendee-1"
        },
        body: JSON.stringify({
          paymentToken: "tok_success"
        })
      }
    );

    const cancelResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      {
        method: "POST",
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const cancelError = await cancelResponse.json();

    assert.equal(cancelResponse.status, 409);
    assert.equal(cancelError.error.code, "INVALID_STATE");

    const retrievalResponse = await testFetch(
      `${baseUrl}/api/bookings/${booking.reference}`,
      {
        headers: {
          "x-user-id": "attendee-1"
        }
      }
    );

    const retrievedBooking = await retrievalResponse.json();

    assert.equal(retrievedBooking.status, "paid");
  } finally {
    await stopServer(server);
  }
});

test("POST /api/events/:id/unpublish returns an event to draft and hides it from public search", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventResponse = await testFetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": "organizer-1"
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });

    const event = await eventResponse.json();

    const tierResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );

    assert.equal(tierResponse.status, 201);

    const publishResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      {
        method: "POST",
        headers: {
          "x-user-id": "organizer-1"
        }
      }
    );

    assert.equal(publishResponse.status, 200);

    const unpublishResponse = await testFetch(
      `${baseUrl}/api/events/${event.id}/unpublish`,
      {
        method: "POST",
        headers: {
          "x-user-id": "organizer-1"
        }
      }
    );

    const unpublishedEvent = await unpublishResponse.json();

    assert.equal(unpublishResponse.status, 200);
    assert.equal(unpublishedEvent.status, "draft");

    const searchResponse = await testFetch(`${baseUrl}/api/events`);
    const searchResult = await searchResponse.json();

    assert.equal(searchResponse.status, 200);
    assert.equal(
      searchResult.events.some((item) => item.id === event.id),
      false
    );
  } finally {
    await stopServer(server);
  }
});

test("GET /api/events returns summaries without tiers for multiple events", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const eventIds = [];

    for (const title of ["Lagos Tech Meetup", "Abuja Tech Summit"]) {
      const eventResponse = await testFetch(`${baseUrl}/api/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": "organizer-1"
        },
        body: JSON.stringify({
          title,
          city: "Lagos",
          venue: "Landmark Centre",
          startsAt: "2027-03-15T17:00:00Z"
        })
      });

      const event = await eventResponse.json();
      eventIds.push(event.id);

      const tierResponse = await testFetch(
        `${baseUrl}/api/events/${event.id}/tiers`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": "organizer-1"
          },
          body: JSON.stringify({
            name: "General Admission",
            priceCents: 500000,
            capacity: 100
          })
        }
      );

      assert.equal(tierResponse.status, 201);

      const publishResponse = await testFetch(
        `${baseUrl}/api/events/${event.id}/publish`,
        {
          method: "POST",
          headers: {
            "x-user-id": "organizer-1"
          }
        }
      );

      assert.equal(publishResponse.status, 200);
    }

    const searchResponse = await testFetch(`${baseUrl}/api/events`);
    const searchResult = await searchResponse.json();

    assert.equal(searchResponse.status, 200);
    assert.equal(searchResult.events.length, 2);

    for (const event of searchResult.events) {
      assert.ok(eventIds.includes(event.id));
      assert.equal(Object.hasOwn(event, "tiers"), false);
    }
  } finally {
    await stopServer(server);
  }
});