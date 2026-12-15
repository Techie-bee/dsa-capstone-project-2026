import { createApp } from "./http/app.js";
import { config } from "./config.js";
import { createSqliteRepository } from "./repositories/sqlite.js";
import { createMaintenanceJob } from "./jobs/maintenance.js";
import { createSeatService } from "./services/seatService.js";
import { systemClock } from "./lib/clock.js";

// Create the SQLite database repository.
const repository = createSqliteRepository();
const clock = systemClock;

// Share one seat service between the API and maintenance job.
const seatService = createSeatService(repository, { clock });

// Pass shared services into the application.
const server = createApp({ repository, clock, seatService });

const expirePendingBookings = createMaintenanceJob(repository, {
  clock,
  seatService
});

async function runMaintenance() {
  try {
    const result = await expirePendingBookings();

    if (result.expiredCount > 0) {
      console.log(`Expired ${result.expiredCount} pending booking(s).`);
    }

    if (result.expiredOfferCount > 0) {
      console.log(`Processed ${result.expiredOfferCount} expired waitlist offer(s).`);
    }
  } catch (error) {
    console.error("Maintenance failed:", error);
  }
}

// Check for expired bookings and offers at startup and every 30 seconds.
void runMaintenance();

const maintenanceInterval = setInterval(() => {
  void runMaintenance();
}, 30_000);

server.listen(config.port, () => {
  console.log(
    `Event Ticketing Platform server running on port ${config.port}`
  );
});

function shutdown() {
  clearInterval(maintenanceInterval);

  server.close(() => {
    repository.close();
    console.log("Server and database connection closed.");
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
