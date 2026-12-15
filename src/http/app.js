import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import {
  resolve,
  relative,
  isAbsolute,
  extname,
  sep
} from "node:path";
import { fileURLToPath } from "node:url";

import { Router } from "./router.js";

import { createMemoryRepository } from "../repositories/memory.js";
import { createEventService } from "../services/eventService.js";
import { createBookingService } from "../services/bookingService.js";
import { createSeatService } from "../services/seatService.js";
import { createWaitlistService } from "../services/waitlistService.js";
import { createAuthService } from "../services/authService.js";
import { requireUser, requireRole } from "./guards.js";
import { createMockPaymentGateway } from "../lib/mockPaymentGateway.js";
import { systemClock } from "../lib/clock.js";

const DEFAULT_PUBLIC_DIR = fileURLToPath(
  new URL("../../public/", import.meta.url)
);

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain; charset=utf-8"
};

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8"
  });

  response.end(JSON.stringify(data));
}

function sendError(response, status, code, message) {
  sendJson(response, status, {
    error: {
      code,
      message
    }
  });
}

function getErrorStatus(code) {
  const statusCodes = {
    VALIDATION: 400,
    INVALID_JSON: 400,
    UNAUTHENTICATED: 401,
    INVALID_CREDENTIALS: 401,
    PAYMENT_DECLINED: 402,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    PAYLOAD_TOO_LARGE: 413,
    SOLD_OUT: 409,
    INVALID_STATE: 409,
    INVALID_TRANSITION: 409,
    BOOKING_EXPIRED: 409,
    EMAIL_TAKEN: 409,
    NOT_SOLD_OUT: 409,
    ALREADY_ON_WAITLIST: 409,
    OFFER_EXPIRED: 409
  };

  return statusCodes[code] || 500;
}

async function readJsonBody(request) {
  let body = "";

  for await (const chunk of request) {
    body += chunk.toString();

    if (body.length > 1_000_000) {
      const error = new Error("Request body is too large");
      error.status = 413;
      error.code = "PAYLOAD_TOO_LARGE";
      throw error;
    }
  }

  if (!body.trim()) {
    return null;
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body contains invalid JSON");
    error.status = 400;
    error.code = "INVALID_JSON";
    throw error;
  }
}

function createRouter(eventService, bookingService, authService, waitlistService) {
  const router = new Router();

  // Register a new account.
  router.post("/api/auth/signup", async (request, response) => {
    const result = await authService.signup(request.body);
    sendJson(response, 201, result);
  });

  // Log in to an existing account.
  router.post("/api/auth/login", async (request, response) => {
    const result = await authService.login(request.body);
    sendJson(response, 200, result);
  });

  // Get the currently authenticated user.
  router.get("/api/auth/me", async (request, response) => {
    const user = await requireUser(request, authService);
    sendJson(response, 200, { user });
  });

  router.get("/health", (request, response) => {
    sendJson(response, 200, {
      status: "ok"
    });
  });

  // Create an event.
  router.post("/api/events", async (request, response) => {
    const user = await requireUser(request, authService);
    requireRole(user, "organizer");

    const event = await eventService.create(
      user.id,
      request.body
    );

    sendJson(response, 201, event);
  });

  // Add a ticket tier to an event.
  router.post("/api/events/:id/tiers", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "organizer");

    const tier = await eventService.addTicketTier(
      user.id,
      params.id,
      request.body
    );

    sendJson(response, 201, tier);
  });

  // Publish an event.
  router.post("/api/events/:id/publish", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "organizer");

    const event = await eventService.publish(
      user.id,
      params.id
    );

    sendJson(response, 200, event);
  });

  // Unpublish an event.
  router.post("/api/events/:id/unpublish", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "organizer");

    const event = await eventService.unpublish(
      user.id,
      params.id
    );

    sendJson(response, 200, event);
  });

  // Search published events.
  router.get("/api/events", async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    const criteria = {
      q: url.searchParams.get("q") || undefined,
      city: url.searchParams.get("city") || undefined,
      from: url.searchParams.get("from") || undefined,
      to: url.searchParams.get("to") || undefined,
      maxPriceCents: url.searchParams.has("maxPriceCents")
        ? Number(url.searchParams.get("maxPriceCents"))
        : undefined,
      onlyAvailable: url.searchParams.get("onlyAvailable") === "true"
    };

    const sortBy = url.searchParams.get("sort") || "date";

    const events = await eventService.search(criteria, sortBy);

    sendJson(response, 200, { events });
  });

  // Get one event and its ticket tiers.
  router.get("/api/events/:id", async (request, response, params) => {
    const event = await eventService.getById(
      params.id,
      undefined
    );

    sendJson(response, 200, event);
  });

  // Create a booking.
  router.post("/api/bookings", async (request, response) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const booking = await bookingService.create(
      user.id,
      request.body
    );

    sendJson(response, 201, booking);
  });

  // Get the signed-in attendee's bookings.
  router.get("/api/bookings/mine", async (request, response) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");
    const bookings = await bookingService.getMine(user.id);
    sendJson(response, 200, bookings);
  });

  // Preview a booking refund.
  router.get("/api/bookings/:reference/refund-preview", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");
    const preview = await bookingService.previewRefund(user.id, params.reference);
    sendJson(response, 200, preview);
  });

  // Get a booking by its reference.
  router.get("/api/bookings/:reference", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const booking = await bookingService.getByReference(
      user.id,
      params.reference
    );

    sendJson(response, 200, booking);
  });

  // Pay for a booking.
  router.post("/api/bookings/:reference/pay", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const booking = await bookingService.pay(
      user.id,
      params.reference,
      request.body?.paymentToken
    );

    sendJson(response, 200, booking);
  });

  // Cancel an unpaid booking.
  router.post("/api/bookings/:reference/cancel", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const booking = await bookingService.cancel(
      user.id,
      params.reference,
      request.body?.confirmRefundKobo
    );

    sendJson(response, 200, booking);
  });

  // Join the waitlist for a sold-out ticket tier.
  router.post("/api/waitlist", async (request, response) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const entry = await waitlistService.join(user.id, request.body);
    sendJson(response, 201, entry);
  });

  // List the authenticated attendee's waitlist entries.
  router.get("/api/waitlist/mine", async (request, response) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");
    const entries = await waitlistService.mine(user.id);
    sendJson(response, 200, entries);
  });

  // Accept a ticket offer from the waitlist.
  router.post("/api/waitlist/:id/accept", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");

    const booking = await waitlistService.accept(user.id, params.id);
    sendJson(response, 201, booking);
  });

  router.post("/api/waitlist/:id/decline", async (request, response, params) => {
    const user = await requireUser(request, authService);
    requireRole(user, "attendee");
    const result = await waitlistService.decline(user.id, params.id);
    sendJson(response, 200, result);
  });

  return router;
}

async function serveStaticFile(request, response, publicDir) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendError(response, 405, "METHOD_NOT_ALLOWED", "Method not allowed");
    return;
  }

  let pathname;

  try {
    pathname = decodeURIComponent(
      new URL(request.url, "http://localhost").pathname
    );
  } catch {
    sendError(response, 400, "INVALID_URL", "Invalid URL");
    return;
  }

  if (pathname === "/") {
    pathname = "/index.html";
  }

  const publicRoot = await realpath(publicDir);
  const filePath = resolve(publicRoot, `.${pathname}`);
  const fileRelativePath = relative(publicRoot, filePath);

  if (
    fileRelativePath === ".." ||
    fileRelativePath.startsWith(`..${sep}`) ||
    isAbsolute(fileRelativePath)
  ) {
    sendError(response, 403, "FORBIDDEN", "Access denied");
    return;
  }

  try {
    const actualFilePath = await realpath(filePath);
    const actualRelativePath = relative(publicRoot, actualFilePath);

    if (
      actualRelativePath === ".." ||
      actualRelativePath.startsWith(`..${sep}`) ||
      isAbsolute(actualRelativePath)
    ) {
      sendError(response, 403, "FORBIDDEN", "Access denied");
      return;
    }

    const file = await readFile(actualFilePath);
    const contentType =
      CONTENT_TYPES[extname(actualFilePath).toLowerCase()] ||
      "application/octet-stream";

    response.writeHead(200, {
      "Content-Type": contentType
    });

    response.end(request.method === "HEAD" ? undefined : file);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      sendError(response, 404, "NOT_FOUND", "File not found");
      return;
    }

    throw error;
  }
}

export function createApp(options = {}) {
  const repository = options.repository || createMemoryRepository();

  const paymentGateway =
    options.paymentGateway || createMockPaymentGateway();

  const eventService = createEventService(repository);
  const authService = createAuthService(repository);

  const clock = options.clock || systemClock;
  const seatService = options.seatService || createSeatService(repository, { clock });
  const waitlistService = createWaitlistService(repository, seatService, { clock });

  const bookingService = createBookingService(
    repository,
    paymentGateway,
    clock,
    seatService
  );

  const router = createRouter(
    eventService,
    bookingService,
    authService,
    waitlistService
  );

  const publicDir = resolve(
    options.publicDir || DEFAULT_PUBLIC_DIR
  );

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      const pathname = url.pathname;

      if (
        request.method !== "GET" &&
        request.method !== "HEAD" &&
        request.headers["content-type"]?.includes("application/json")
      ) {
        request.body = await readJsonBody(request);
      }

      const route = router.match(request.method, pathname);

      if (route) {
        await route.handler(request, response, route.params);
        return;
      }

      if (pathname.startsWith("/api/") || pathname === "/api") {
        sendError(response, 404, "NOT_FOUND", "API route not found");
        return;
      }

      await serveStaticFile(request, response, publicDir);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      const code = error.code || "INTERNAL_SERVER_ERROR";
      const status = error.status || getErrorStatus(code);
      const message =
        status < 500 ? error.message : "An unexpected error occurred";

      sendError(response, status, code, message);
    }
  });
}
