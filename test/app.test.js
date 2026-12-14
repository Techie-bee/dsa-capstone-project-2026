import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createApp } from "../src/http/app.js";

// Starts the server on a temporary available port.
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

// Closes the server after a test.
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

test("GET /health returns a successful health response", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, { status: "ok" });
  } finally {
    await stopServer(server);
  }
});

test("Unknown API routes return a JSON 404 error", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await fetch(`${baseUrl}/api/unknown`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.deepEqual(body, {
      error: {
        code: "NOT_FOUND",
        message: "API route not found"
      }
    });
  } finally {
    await stopServer(server);
  }
});

test("Invalid JSON returns a JSON 400 error", async () => {
  const { server, baseUrl } = await startServer();

  try {
    const response = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: "{invalid json"
    });

    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, {
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON"
      }
    });
  } finally {
    await stopServer(server);
  }
});

test("Static files are served from the public directory", async () => {
  const temporaryDir = await mkdtemp(
    join(tmpdir(), "event-ticketing-")
  );

  const publicDir = join(temporaryDir, "public");

  await mkdir(publicDir);
  await writeFile(
    join(publicDir, "index.html"),
    "<h1>Event Ticketing Platform</h1>"
  );

  const { server, baseUrl } = await startServer({ publicDir });

  try {
    const response = await fetch(baseUrl);
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.match(body, /Event Ticketing Platform/);
    assert.match(
      response.headers.get("content-type"),
      /text\/html/
    );
  } finally {
    await stopServer(server);
    await rm(temporaryDir, { recursive: true, force: true });
  }
});

test("Static file requests cannot escape the public directory", async () => {
  const temporaryDir = await mkdtemp(
    join(tmpdir(), "event-ticketing-")
  );

  const publicDir = join(temporaryDir, "public");

  await mkdir(publicDir);
  await writeFile(
    join(temporaryDir, "secret.txt"),
    "This file must not be accessible"
  );

  const { server, baseUrl } = await startServer({ publicDir });

  try {
    const response = await fetch(
      `${baseUrl}/%2e%2e%2fsecret.txt`
    );

    const body = await response.json();

    assert.equal(response.status, 403);
    assert.deepEqual(body, {
      error: {
        code: "FORBIDDEN",
        message: "Access denied"
      }
    });
  } finally {
    await stopServer(server);
    await rm(temporaryDir, { recursive: true, force: true });
  }
});
