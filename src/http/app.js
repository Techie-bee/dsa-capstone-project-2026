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

function createRouter() {
  const router = new Router();

  router.get("/health", (request, response) => {
    sendJson(response, 200, {
      status: "ok"
    });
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
  const router = createRouter();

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

      const status = error.status || 500;
      const code = error.code || "INTERNAL_SERVER_ERROR";
      const message =
        status < 500 ? error.message : "An unexpected error occurred";

      sendError(response, status, code, message);
    }
  });
}
