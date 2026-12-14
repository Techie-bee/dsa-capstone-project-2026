
import { createApp } from "./http/app.js";
import { config } from "./config.js";
import { createSqliteRepository } from "./repositories/sqlite.js";

// Create the SQLite database repository.
const repository = createSqliteRepository();

// Pass the SQLite repository into the application.
const server = createApp({ repository });

server.listen(config.port, () => {
  console.log(
    `Event Ticketing Platform server running on port ${config.port}`
  );
});

// Close the database when the server shuts down.
function shutdown() {
  server.close(() => {
    repository.close();
    console.log("Server and database connection closed.");
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
