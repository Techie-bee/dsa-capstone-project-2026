import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/http/app.js";

process.env.JWT_SECRET ||= "build-7-test-secret-that-is-long-enough-123456";
process.env.TICKET_TOKEN_SECRET ||= "build-9-test-ticket-secret-that-is-long-enough-123456";

async function startServer() {
  const server = createApp();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { server, baseUrl: "http://127.0.0.1:" + server.address().port };
}

async function stopServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

test("API responses include the required security headers", async () => {
  const { server, baseUrl } = await startServer();
  try {
    const response = await fetch(baseUrl + "/health");
    assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  } finally {
    await stopServer(server);
  }
});

test("login requests are rate limited by IP", async () => {
  const { server, baseUrl } = await startServer();
  try {
    let response;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      response = await fetch(baseUrl + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "missing@example.test", password: "wrong-password" })
      });
    }
    assert.equal(response.status, 429);
    const result = await response.json();
    assert.equal(result.error.code, "RATE_LIMITED");
  } finally {
    await stopServer(server);
  }
});

test("check-in requests are rate limited by IP", async () => {
  const { server, baseUrl } = await startServer();
  try {
    let response;
    for (let attempt = 0; attempt < 31; attempt += 1) {
      response = await fetch(baseUrl + "/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
    }
    assert.equal(response.status, 429);
    const result = await response.json();
    assert.equal(result.error.code, "RATE_LIMITED");
  } finally {
    await stopServer(server);
  }
});
