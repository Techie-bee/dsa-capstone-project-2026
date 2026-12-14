import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = dirname(fileURLToPath(import.meta.url));

const schema = readFileSync(
  join(currentDirectory, "schema.sql"),
  "utf8"
);

export function createDatabase(
  databasePath = process.env.DATABASE_PATH ||
    join(currentDirectory, "../../data/ticketing.db")
) {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const db = new DatabaseSync(databasePath);

  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(schema);

  const eventColumns = db.prepare(
    "PRAGMA table_info(events)"
  ).all();

  const hasIsFreeColumn = eventColumns.some(
    (column) => column.name === "is_free"
  );

  if (!hasIsFreeColumn) {
    db.exec(`
      ALTER TABLE events
      ADD COLUMN is_free INTEGER NOT NULL DEFAULT 0
      CHECK (is_free IN (0, 1))
    `);
  }

  return db;
}
