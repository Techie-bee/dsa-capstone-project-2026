import {
  randomBytes,
  scrypt,
  timingSafeEqual
} from "node:crypto";

import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

const SALT_LENGTH = 16;
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new TypeError("Password must contain at least 8 characters");
  }

  const salt = randomBytes(SALT_LENGTH).toString("hex");

  const derivedKey = await scryptAsync(
    password,
    salt,
    KEY_LENGTH
  );

  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  if (
    typeof password !== "string" ||
    typeof storedHash !== "string"
  ) {
    return false;
  }

  const parts = storedHash.split(":");

  if (parts.length !== 2) {
    return false;
  }

  const [salt, hash] = parts;

  if (
    !/^[a-f0-9]{32}$/i.test(salt) ||
    !/^[a-f0-9]{128}$/i.test(hash)
  ) {
    return false;
  }

  const storedKey = Buffer.from(hash, "hex");

  const suppliedKey = await scryptAsync(
    password,
    salt,
    KEY_LENGTH
  );

  return timingSafeEqual(
    storedKey,
    suppliedKey
  );
}
