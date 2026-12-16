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

  // Migrate older waitlist tables to support the cancelled status.
  const waitlistTable = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'waitlist_entries'"
  ).get();

  if (waitlistTable && !waitlistTable.sql.includes("'cancelled'")) {
    db.exec("BEGIN IMMEDIATE");

    try {
      db.exec("DROP INDEX IF EXISTS idx_waitlist_tier_status_sequence");
      db.exec("DROP INDEX IF EXISTS idx_waitlist_attendee_status");
      db.exec("ALTER TABLE waitlist_entries RENAME TO waitlist_entries_legacy");

      db.exec(`
        CREATE TABLE waitlist_entries (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL,
          tier_id TEXT NOT NULL,
          attendee_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'waiting'
            CHECK (status IN ('waiting', 'offered', 'accepted', 'declined', 'expired', 'cancelled')),
          joined_at TEXT NOT NULL,
          sequence INTEGER NOT NULL,
          offer_expires_at TEXT,
          FOREIGN KEY (event_id) REFERENCES events(id),
          FOREIGN KEY (tier_id) REFERENCES ticket_tiers(id),
          FOREIGN KEY (attendee_id) REFERENCES users(id),
          UNIQUE (tier_id, sequence)
        )
      `);

      db.exec(`
        INSERT INTO waitlist_entries (
          id, event_id, tier_id, attendee_id, status,
          joined_at, sequence, offer_expires_at
        )
        SELECT
          id, event_id, tier_id, attendee_id, status,
          joined_at, sequence, offer_expires_at
        FROM waitlist_entries_legacy
      `);

      db.exec("DROP TABLE waitlist_entries_legacy");

      db.exec(`
        CREATE INDEX idx_waitlist_tier_status_sequence
        ON waitlist_entries(tier_id, status, sequence)
      `);

      db.exec(`
        CREATE INDEX idx_waitlist_attendee_status
        ON waitlist_entries(attendee_id, status)
      `);

      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  // Add authentication fields to databases created before Build 7.
  const userColumns = db.prepare(
    "PRAGMA table_info(users)"
  ).all();

  if (!userColumns.some((column) => column.name === "email")) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT");
  }

  if (!userColumns.some((column) => column.name === "password_hash")) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
  }

  if (!userColumns.some((column) => column.name === "role")) {
    db.exec(`
      ALTER TABLE users
      ADD COLUMN role TEXT NOT NULL DEFAULT 'attendee'
      CHECK (role IN ('attendee', 'organizer', 'staff'))
    `);
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
    ON users(email)
  `);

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

  // Add the held column to ticket tiers created before seat-hold support.
  const tierColumns = db.prepare(
    "PRAGMA table_info(ticket_tiers)"
  ).all();

  if (!tierColumns.some((column) => column.name === "held")) {
    db.exec(
      "ALTER TABLE ticket_tiers ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK (held >= 0)"
    );
  }

  const bookingColumns = db.prepare(
    "PRAGMA table_info(bookings)"
  ).all();

  if (!bookingColumns.some((column) => column.name === "expired_at")) {
    db.exec("ALTER TABLE bookings ADD COLUMN expired_at TEXT");
  }

  if (!bookingColumns.some((column) => column.name === "checked_in_at")) {
    db.exec("ALTER TABLE bookings ADD COLUMN checked_in_at TEXT");
  }

  if (!bookingColumns.some((column) => column.name === "refund_amount_cents")) {
    db.exec(
      "ALTER TABLE bookings ADD COLUMN refund_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount_cents >= 0)"
    );
  }

  if (!bookingColumns.some((column) => column.name === "refund_transaction_id")) {
    db.exec("ALTER TABLE bookings ADD COLUMN refund_transaction_id TEXT");
  }

  return db;
}
