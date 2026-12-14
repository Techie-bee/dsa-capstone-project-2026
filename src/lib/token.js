import {
  createHmac,
  timingSafeEqual
} from "node:crypto";

const TOKEN_LIFETIME_SECONDS = 60 * 60;

function getSecret() {
  const secret = process.env.JWT_SECRET;

  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }

  return secret;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function createSignature(input, secret) {
  return createHmac("sha256", secret)
    .update(input)
    .digest("base64url");
}

export function signToken(user) {
  if (
    !user ||
    typeof user.id !== "string" ||
    typeof user.role !== "string"
  ) {
    throw new TypeError("A valid user is required to sign a token");
  }

  const now = Math.floor(Date.now() / 1000);

  const header = {
    alg: "HS256",
    typ: "JWT"
  };

  const payload = {
    sub: user.id,
    role: user.role,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS
  };

  const unsignedToken = `${encode(header)}.${encode(payload)}`;
  const signature = createSignature(unsignedToken, getSecret());

  return `${unsignedToken}.${signature}`;
}

export function verifyToken(token) {
  if (typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 3) {
    return null;
  }

  try {
    const [encodedHeader, encodedPayload, suppliedSignature] = parts;

    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8")
    );

    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return null;
    }

    const secret = getSecret();
    const expectedSignature = createSignature(
      `${encodedHeader}.${encodedPayload}`,
      secret
    );

    const expectedBuffer = Buffer.from(expectedSignature);
    const suppliedBuffer = Buffer.from(suppliedSignature);

    if (
      expectedBuffer.length !== suppliedBuffer.length ||
      !timingSafeEqual(expectedBuffer, suppliedBuffer)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    );

    const now = Math.floor(Date.now() / 1000);

    if (
      typeof payload.sub !== "string" ||
      !payload.sub ||
      !["attendee", "organizer", "staff"].includes(payload.role) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now ||
      !Number.isInteger(payload.iat) ||
      payload.iat > now
    ) {
      return null;
    }

    return {
      id: payload.sub,
      role: payload.role
    };
  } catch {
    return null;
  }
}
