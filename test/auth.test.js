import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { createApp } from "../src/http/app.js";

process.env.JWT_SECRET ||= "build-7-test-secret-that-is-long-enough-123456";

async function startServer() {
  const server = createApp();

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`
  };
}

async function stopServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function signup(baseUrl, details = {}) {
  return fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "attendee@example.test",
      password: "test-password-123",
      ...details
    })
  });
}

function createExpiredToken(userId, role = "attendee") {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");

  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: userId,
    role,
    iat: 1,
    exp: 2
  });

  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", process.env.JWT_SECRET)
    .update(unsigned)
    .digest("base64url");

  return `${unsigned}.${signature}`;
}

test("Signup creates an attendee account and returns a token", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await signup(baseUrl);
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.user.email, "attendee@example.test");
    assert.equal(body.user.role, "attendee");
    assert.equal(typeof body.user.id, "string");
    assert.equal(typeof body.token, "string");
    assert.equal(body.user.password, undefined);
    assert.equal(body.user.passwordHash, undefined);
  } finally {
    await stopServer(server);
  }
});

test("Signup rejects an email that is already registered", async () => {
  const { server, baseUrl } = await startServer();

  try {
    await signup(baseUrl);

    const response = await signup(baseUrl);
    const body = await response.json();

    assert.equal(response.status, 409);
    assert.equal(body.error.code, "EMAIL_TAKEN");
  } finally {
    await stopServer(server);
  }
});

test("Signup rejects a password shorter than eight characters", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await signup(baseUrl, {
      password: "short"
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error.code, "VALIDATION");
  } finally {
    await stopServer(server);
  }
});

test("Login succeeds with the correct password", async () => {
  const { server, baseUrl } = await startServer();

  try {
    await signup(baseUrl);

    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "attendee@example.test",
        password: "test-password-123"
      })
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.user.email, "attendee@example.test");
    assert.equal(typeof body.token, "string");
  } finally {
    await stopServer(server);
  }
});

test("Unknown email and wrong password return the same error", async () => {
  const { server, baseUrl } = await startServer();

  try {
    await signup(baseUrl);

    const attempts = [
      { email: "unknown@example.test", password: "test-password-123" },
      { email: "attendee@example.test", password: "wrong-password" }
    ];

    const results = [];

    for (const credentials of attempts) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials)
      });

      results.push({
        status: response.status,
        body: await response.json()
      });
    }

    assert.equal(results[0].status, 401);
    assert.equal(results[1].status, 401);
    assert.deepEqual(results[0].body, results[1].body);
    assert.equal(results[0].body.error.code, "INVALID_CREDENTIALS");
  } finally {
    await stopServer(server);
  }
});

test("GET /api/auth/me rejects a missing token", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await fetch(`${baseUrl}/api/auth/me`);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.error.code, "UNAUTHENTICATED");
  } finally {
    await stopServer(server);
  }
});

test("GET /api/auth/me rejects a tampered token", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const signupResponse = await signup(baseUrl);
    const account = await signupResponse.json();
    const tamperedToken = account.token.slice(0, -1) + "x";

    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tamperedToken}` }
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.error.code, "UNAUTHENTICATED");
  } finally {
    await stopServer(server);
  }
});

test("GET /api/auth/me rejects an expired token", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const expiredToken = createExpiredToken("expired-user");

    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` }
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.error.code, "UNAUTHENTICATED");
  } finally {
    await stopServer(server);
  }
});

test("An attendee cannot create an event", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const signupResponse = await signup(baseUrl);
    const account = await signupResponse.json();

    const response = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${account.token}`
      },
      body: JSON.stringify({
        title: "Test Event",
        venue: "Test Venue",
        city: "Lagos",
        date: "2027-06-20"
      })
    });
    const body = await response.json();

    assert.equal(response.status, 403);
    assert.equal(body.error.code, "FORBIDDEN");
  } finally {
    await stopServer(server);
  }
});

test("An organizer cannot add a ticket tier to another organizer's event", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const firstSignup = await signup(baseUrl, {
      email: "organizer-a@example.test",
      role: "organizer"
    });
    const organizerA = await firstSignup.json();

    const secondSignup = await signup(baseUrl, {
      email: "organizer-b@example.test",
      role: "organizer"
    });
    const organizerB = await secondSignup.json();

    const eventResponse = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${organizerA.token}`
      },
      body: JSON.stringify({
        title: "Lagos Tech Meetup",
        city: "Lagos",
        venue: "Landmark Centre",
        startsAt: "2027-03-15T17:00:00Z"
      })
    });
    const event = await eventResponse.json();

    assert.equal(eventResponse.status, 201);

    const tierResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${organizerB.token}`
        },
        body: JSON.stringify({
          name: "General Admission",
          priceCents: 500000,
          capacity: 100
        })
      }
    );
    const result = await tierResponse.json();

    assert.equal(tierResponse.status, 403);
    assert.equal(result.error.code, "FORBIDDEN");
  } finally {
    await stopServer(server);
  }
});
