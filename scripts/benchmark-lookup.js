
import { performance } from "node:perf_hooks";

// Create a collection of 100,000 sample bookings.
const bookings = [];
const bookingsByReference = new Map();

for (let i = 0; i < 100000; i++) {
  const booking = {
    id: i + 1,
    reference: `BOOK${String(i + 1).padStart(6, "0")}`,
    attendeeId: `attendee-${i + 1}`
  };

  bookings.push(booking);
  bookingsByReference.set(booking.reference, booking);
}

// Search for the last booking in both collections.
const targetReference = "BOOK100000";

// Measure Array.find().
const arrayStart = performance.now();

const arrayResult = bookings.find(
  (booking) => booking.reference === targetReference
);

const arrayEnd = performance.now();

// Measure Map.get().
const mapStart = performance.now();

const mapResult = bookingsByReference.get(targetReference);

const mapEnd = performance.now();

// Display the results.
console.log("\nBOOKING LOOKUP BENCHMARK");
console.log("------------------------");

console.log(`Bookings tested: ${bookings.length}`);
console.log(`Target reference: ${targetReference}`);

console.log("\nArray.find()");
console.log(`Found booking: ${arrayResult.reference}`);
console.log(`Time: ${(arrayEnd - arrayStart).toFixed(4)} ms`);

console.log("\nMap.get()");
console.log(`Found booking: ${mapResult.reference}`);
console.log(`Time: ${(mapEnd - mapStart).toFixed(4)} ms`);

console.log("\nBIG O COMPARISON");
console.log("Array.find(): O(n) - search may inspect every booking.");
console.log("Map.get(): O(1) average - direct lookup by reference.");
