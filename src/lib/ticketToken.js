import {
  createHmac,
  timingSafeEqual
} from "node:crypto";

function getSecret() {
  const secret = process.env.TICKET_TOKEN_SECRET;

  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error(
      "TICKET_TOKEN_SECRET must contain at least 32 characters"
    );
  }

  return secret;
}

function createSignature(payload, secret) {
  return createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
}

export function signTicketToken(reference) {
  if (typeof reference !== "string" || !reference.trim()) {
    throw new TypeError("A valid booking reference is required");
  }

  const payload = {
    reference: reference.trim().toUpperCase(),
    iat: Math.floor(Date.now() / 1000)
  };

  const encodedPayload = Buffer
    .from(JSON.stringify(payload))
    .toString("base64url");

  const signature = createSignature(encodedPayload, getSecret());

  return encodedPayload + "." + signature;
}

export function verifyTicketToken(token) {
  if (typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

  try {
    const [encodedPayload, suppliedSignature] = parts;
    const expectedSignature = createSignature(
      encodedPayload,
      getSecret()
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

    if (
      typeof payload.reference !== "string" ||
      !payload.reference.trim() ||
      !Number.isInteger(payload.iat) ||
      payload.iat < 0 ||
      payload.iat > Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return {
      reference: payload.reference,
      iat: payload.iat
    };
  } catch {
    return null;
  }
}
