import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { hashPassword } from "../src/lib/password.js";
import { createDatabase } from "../src/db/connection.js";

const repository = createSqliteRepository();
const database = createDatabase();

const events = [
  {
    id: "seed-event-1",
    organizerId: "seed-organizer-1",
    title: "Lagos Tech Conference",
    city: "Lagos",
    venue: "Eko Hotel",
    date: "2027-03-15",
    status: "published",
    isFree: false,
    tiers: [
      { id: "seed-tier-1", name: "Regular", priceCents: 1000000, capacity: 100, sold: 35 },
      { id: "seed-tier-2", name: "VIP", priceCents: 2500000, capacity: 30, sold: 10 }
    ]
  },
  {
    id: "seed-event-2",
    organizerId: "seed-organizer-1",
    title: "Abuja Business Summit",
    city: "Abuja",
    venue: "Transcorp Hilton",
    date: "2027-04-20",
    status: "published",
    isFree: false,
    tiers: [
      { id: "seed-tier-3", name: "Standard", priceCents: 1500000, capacity: 150, sold: 80 },
      { id: "seed-tier-4", name: "Executive", priceCents: 3500000, capacity: 40, sold: 20 },
      { id: "seed-tier-13", name: "Premium", priceCents: 5000000, capacity: 20, sold: 5 }
    ]
  },
  {
    id: "seed-event-3",
    organizerId: "seed-organizer-1",
    title: "Port Harcourt Music Festival",
    city: "Port Harcourt",
    venue: "Yakubu Gowon Stadium",
    date: "2027-05-10",
    status: "published",
    isFree: false,
    tiers: [
      { id: "seed-tier-5", name: "Regular", priceCents: 500000, capacity: 500, sold: 500 },
      { id: "seed-tier-6", name: "VIP", priceCents: 2000000, capacity: 100, sold: 100 },
      { id: "seed-tier-14", name: "Backstage", priceCents: 5000000, capacity: 30, sold: 30 }
    ]
  },
  {
    id: "seed-event-4",
    organizerId: "seed-organizer-1",
    title: "Nigeria AI Innovation Summit",
    city: "Lagos",
    venue: "Landmark Centre",
    date: "2027-06-12",
    status: "published",
    isFree: false,
    tiers: [
      { id: "seed-tier-7", name: "Regular", priceCents: 1500000, capacity: 200, sold: 0 },
      { id: "seed-tier-8", name: "VIP", priceCents: 3500000, capacity: 50, sold: 0 },
      { id: "seed-tier-15", name: "Corporate", priceCents: 7500000, capacity: 20, sold: 0 }
    ]
  },
  {
    id: "seed-event-5",
    organizerId: "seed-organizer-1",
    title: "Africa Health and Wellness Forum",
    city: "Abuja",
    venue: "Shehu Musa Yar'Adua Centre",
    date: "2027-07-18",
    status: "published",
    isFree: false,
    tiers: [
      { id: "seed-tier-9", name: "Regular", priceCents: 800000, capacity: 150, sold: 0 },
      { id: "seed-tier-10", name: "VIP", priceCents: 2000000, capacity: 40, sold: 0 }
    ]
  },
  {
    id: "seed-event-6",
    organizerId: "seed-organizer-1",
    title: "Lagos Fitness and Active Living Festival",
    city: "Lagos",
    venue: "Muri Okunola Park",
    date: "2027-08-22",
    status: "published",
    isFree: true,
    tiers: [
      { id: "seed-tier-11", name: "Free Entry", priceCents: 0, capacity: 150, sold: 50 }
    ]
  }
];

try {
  const demoUsers = [
    { id: "seed-organizer-1", email: "organizer@example.com", role: "organizer" },
    { id: "seed-attendee-1", email: "attendee@example.com", role: "attendee" },
    { id: "seed-staff-1", email: "staff@example.com", role: "staff" }
  ];

  for (const user of demoUsers) {
    const existingUser = await repository.getUserByEmail(user.email);

    if (!existingUser) {
      const existingId = await repository.getUserById(user.id);
      const passwordHash = await hashPassword("password");

      if (existingId && !existingId.email) {
        database.prepare(
          "UPDATE users SET email = ?, password_hash = ?, role = ? WHERE id = ? AND email IS NULL"
        ).run(user.email, passwordHash, user.role, user.id);
        console.log(`Repaired demo account: ${user.email} (${user.role})`);
      } else {
        await repository.createUser({
          ...user,
          passwordHash
        });
        console.log(`Created demo account: ${user.email} (${user.role})`);
      }
    } else {
      console.log(`Demo account already exists: ${user.email}`);
    }
  }

  const existingBookings = await repository.getAllBookings();

  for (const event of events) {
    await repository.saveEvent({
      id: event.id,
      organizerId: event.organizerId,
      title: event.title,
      city: event.city,
      venue: event.venue,
      date: event.date,
      status: event.status,
      isFree: event.isFree
    });

    for (const tier of event.tiers) {
      const existingTier = await repository.getTier(tier.id);

      let sold = tier.sold;

      if (existingTier) {
        sold = existingTier.sold;

        const hasBookingHistory = existingBookings.some(
          (booking) => booking.tierId === tier.id
        );

        if (existingTier.sold === 0 && tier.sold > 0 && !hasBookingHistory) {
          sold = tier.sold;
        }
      }

      await repository.saveTier({
        ...tier,
        eventId: event.id,
        sold
      });
    }
  }

  const oldFitnessVipTier = await repository.getTier("seed-tier-12");

  if (oldFitnessVipTier) {
    await repository.deleteTier("seed-tier-12");
  }

  console.log("Database seeded successfully.");
  console.log(`Published events: ${events.length}`);

  for (const event of events) {
    console.log(`- ${event.title}: ${event.tiers.length} ticket tiers`);
  }
} catch (error) {
  console.error("Database seeding failed:", error);
  process.exitCode = 1;
} finally {
  repository.close();
}
