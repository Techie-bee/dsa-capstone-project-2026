const port = Number(process.env.PORT ?? 3000);
const jwtSecret = process.env.JWT_SECRET;

if (
  !Number.isInteger(port) ||
  port < 0 ||
  port > 65535
) {
  throw new Error("PORT must be a number between 0 and 65535");
}

if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must contain at least 32 characters");
}

export const config = Object.freeze({
  port
});
