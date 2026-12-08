import { randomUUID, randomInt } from "node:crypto";

export function newId() {
  return randomUUID();
}

export function newReference() {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let reference = "";

  for (let i = 0; i < 8; i++) {
    const index = randomInt(characters.length);
    reference += characters[index];
  }

  return reference;
}