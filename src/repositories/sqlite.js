import { createDatabase } from "../db/connection.js";
import { newId, newReference } from "../domain/ids.js";
import { DomainError } from "../domain/errors.js";

export function createSqliteRepository(databasePath) {
  const db = createDatabase(databasePath);

  function ensureUser(userId) {
    db.prepare(`
      INSERT INTO users (id)
      VALUES (?)
      ON CONFLICT(id) DO NOTHING
    `).run(userId);
  }

  function toBooking(row) {
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      reference: row.reference,
      eventId: row.event_id,
      tierId: row.tier_id,
      attendeeId: row.attendee_id,
      quantity: row.quantity,
      unitPriceCents: row.unit_price_cents,
      totalCents: row.total_cents,
      status: row.status,
      createdAt: row.created_at,
      paidAt: row.paid_at,
      cancelledAt: row.cancelled_at,
      transactionId: row.transaction_id
    };
  }

  return {
    // User accounts
    async createUser(user) {
      const email = user.email.trim().toLowerCase();

      try {
        db.prepare(`
          INSERT INTO users (id, email, password_hash, role)
          VALUES (?, ?, ?, ?)
        `).run(
          user.id,
          email,
          user.passwordHash,
          user.role
        );
      } catch (error) {
        if (error.code === "ERR_SQLITE_ERROR" &&
            error.message.includes("UNIQUE constraint failed")) {
          throw new DomainError(
            "Email is already registered",
            "EMAIL_TAKEN"
          );
        }

        throw error;
      }

      return {
        ...user,
        email
      };
    },

    async getUserByEmail(email) {
      const row = db.prepare(`
        SELECT id, email, password_hash, role, created_at
        FROM users
        WHERE email = ?
      `).get(email.trim().toLowerCase());

      return row ? {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        createdAt: row.created_at
      } : null;
    },

    async getUserById(id) {
      const row = db.prepare(`
        SELECT id, email, password_hash, role, created_at
        FROM users
        WHERE id = ?
      `).get(id);

      return row ? {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        createdAt: row.created_at
      } : null;
    },

    async getAllUsers() {
      const rows = db.prepare(`
        SELECT id, email, password_hash, role, created_at
        FROM users
      `).all();

      return rows.map((row) => ({
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        createdAt: row.created_at
      }));
    },

    async getEvent(id) {
      const row = db.prepare(`
        SELECT *
        FROM events
        WHERE id = ?
      `).get(id);

      return row ? {
        id: row.id,
        organizerId: row.organizer_id,
        title: row.title,
        city: row.city,
        venue: row.venue,
        date: row.date,
        status: row.status,
        isFree: Boolean(row.is_free)
      } : null;
    },

    async getAllEvents() {
      const rows = db.prepare(`
        SELECT *
        FROM events
      `).all();

      return rows.map((row) => ({
        id: row.id,
        organizerId: row.organizer_id,
        title: row.title,
        city: row.city,
        venue: row.venue,
        date: row.date,
        status: row.status,
        isFree: Boolean(row.is_free)
      }));
    },

    async saveEvent(event) {
      ensureUser(event.organizerId);

      db.prepare(`
        INSERT INTO events (
          id,
          organizer_id,
          title,
          city,
          venue,
          date,
          status,
          is_free
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          organizer_id = excluded.organizer_id,
          title = excluded.title,
          city = excluded.city,
          venue = excluded.venue,
          date = excluded.date,
          status = excluded.status,
          is_free = excluded.is_free
      `).run(
        event.id,
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.status,
        event.isFree ? 1 : 0
      );

      return event;
    },

    async getTier(id) {
      const row = db.prepare(`
        SELECT *
        FROM ticket_tiers
        WHERE id = ?
      `).get(id);

      return row ? {
        id: row.id,
        eventId: row.event_id,
        name: row.name,
        priceCents: row.price_cents,
        capacity: row.capacity,
        sold: row.sold,
        seatsLeft: row.capacity - row.sold
      } : null;
    },

    async getTiersForEvent(eventId) {
      const rows = db.prepare(`
        SELECT *
        FROM ticket_tiers
        WHERE event_id = ?
      `).all(eventId);

      return rows.map((row) => ({
        id: row.id,
        eventId: row.event_id,
        name: row.name,
        priceCents: row.price_cents,
        capacity: row.capacity,
        sold: row.sold,
        seatsLeft: row.capacity - row.sold
      }));
    },

    async getAllTiers() {
      const rows = db.prepare(`
        SELECT *
        FROM ticket_tiers
      `).all();

      return rows.map((row) => ({
        id: row.id,
        eventId: row.event_id,
        name: row.name,
        priceCents: row.price_cents,
        capacity: row.capacity,
        sold: row.sold,
        seatsLeft: row.capacity - row.sold
      }));
    },

    async saveTier(tier) {
      db.prepare(`
        INSERT INTO ticket_tiers (
          id,
          event_id,
          name,
          price_cents,
          capacity,
          sold
        )
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          event_id = excluded.event_id,
          name = excluded.name,
          price_cents = excluded.price_cents,
          capacity = excluded.capacity,
          sold = excluded.sold
      `).run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold
      );

      return {
        ...tier,
        seatsLeft: tier.capacity - tier.sold
      };
    },

    async deleteTier(id) {
      const tier = await this.getTier(id);

      if (!tier) {
        throw new DomainError(
          "Ticket tier not found",
          "NOT_FOUND"
        );
      }

      const booking = db.prepare(`
        SELECT id
        FROM bookings
        WHERE tier_id = ?
        LIMIT 1
      `).get(id);

      if (booking) {
        throw new DomainError(
          "Cannot delete a ticket tier with existing bookings",
          "INVALID_STATE"
        );
      }

      db.prepare(`
        DELETE FROM ticket_tiers
        WHERE id = ?
      `).run(id);

      return true;
    },

    async getBooking(id) {
      const row = db.prepare(`
        SELECT *
        FROM bookings
        WHERE id = ?
      `).get(id);

      return toBooking(row);
    },

    async getBookingByReference(reference) {
      if (typeof reference !== "string") {
        return null;
      }

      const row = db.prepare(`
        SELECT *
        FROM bookings
        WHERE reference = ?
      `).get(reference.trim().toUpperCase());

      return toBooking(row);
    },

    async getAllBookings() {
      const rows = db.prepare(`
        SELECT *
        FROM bookings
      `).all();

      return rows.map(toBooking);
    },

    async saveBooking(booking) {
      ensureUser(booking.attendeeId);

      db.prepare(`
        INSERT INTO bookings (
          id,
          reference,
          event_id,
          tier_id,
          attendee_id,
          quantity,
          unit_price_cents,
          total_cents,
          status,
          created_at,
          paid_at,
          cancelled_at,
          transaction_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          reference = excluded.reference,
          event_id = excluded.event_id,
          tier_id = excluded.tier_id,
          attendee_id = excluded.attendee_id,
          quantity = excluded.quantity,
          unit_price_cents = excluded.unit_price_cents,
          total_cents = excluded.total_cents,
          status = excluded.status,
          paid_at = excluded.paid_at,
          cancelled_at = excluded.cancelled_at,
          transaction_id = excluded.transaction_id
      `).run(
        booking.id,
        booking.reference,
        booking.eventId,
        booking.tierId,
        booking.attendeeId,
        booking.quantity,
        booking.unitPriceCents,
        booking.totalCents,
        booking.status,
        booking.createdAt,
        booking.paidAt ?? null,
        booking.cancelledAt ?? null,
        booking.transactionId ?? null
      );

      return booking;
    },

    async createBookingWithSeatReservation({
      tierId,
      attendeeId,
      quantity
    }) {
      if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10
      ) {
        throw new DomainError(
          "Quantity must be an integer between 1 and 10",
          "VALIDATION"
        );
      }

      db.exec("BEGIN IMMEDIATE");

      try {
        const tierRow = db.prepare(`
          SELECT *
          FROM ticket_tiers
          WHERE id = ?
        `).get(tierId);

        if (!tierRow) {
          throw new DomainError(
            "Ticket tier not found",
            "NOT_FOUND"
          );
        }

        const result = db.prepare(`
          UPDATE ticket_tiers
          SET sold = sold + ?
          WHERE id = ?
          AND sold + ? <= capacity
        `).run(quantity, tierId, quantity);

        if (result.changes === 0) {
          throw new DomainError(
            "Not enough tickets available",
            "SOLD_OUT"
          );
        }

        ensureUser(attendeeId);

        const booking = {
          id: newId(),
          reference: newReference(),
          eventId: tierRow.event_id,
          tierId,
          attendeeId,
          quantity,
          unitPriceCents: tierRow.price_cents,
          totalCents: tierRow.price_cents * quantity,
          status: "pending",
          createdAt: new Date().toISOString(),
          paidAt: null,
          cancelledAt: null,
          transactionId: null
        };

        db.prepare(`
          INSERT INTO bookings (
            id,
            reference,
            event_id,
            tier_id,
            attendee_id,
            quantity,
            unit_price_cents,
            total_cents,
            status,
            created_at,
            paid_at,
            cancelled_at,
            transaction_id
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          booking.id,
          booking.reference,
          booking.eventId,
          booking.tierId,
          booking.attendeeId,
          booking.quantity,
          booking.unitPriceCents,
          booking.totalCents,
          booking.status,
          booking.createdAt,
          null,
          null,
          null
        );

        db.exec("COMMIT");

        return booking;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async cancelBookingWithSeatRelease(bookingId) {
      db.exec("BEGIN IMMEDIATE");

      try {
        const bookingRow = db.prepare(`
          SELECT *
          FROM bookings
          WHERE id = ?
        `).get(bookingId);

        if (!bookingRow) {
          throw new DomainError(
            "Booking not found",
            "NOT_FOUND"
          );
        }

        if (bookingRow.status !== "pending") {
          throw new DomainError(
            "Only pending bookings can be cancelled",
            "INVALID_STATE"
          );
        }

        const updateBooking = db.prepare(`
          UPDATE bookings
          SET status = 'cancelled',
              cancelled_at = ?
          WHERE id = ?
          AND status = 'pending'
        `).run(new Date().toISOString(), bookingId);

        if (updateBooking.changes === 0) {
          throw new DomainError(
            "Only pending bookings can be cancelled",
            "INVALID_STATE"
          );
        }

        const releaseSeats = db.prepare(`
          UPDATE ticket_tiers
          SET sold = sold - ?
          WHERE id = ?
          AND sold >= ?
        `).run(
          bookingRow.quantity,
          bookingRow.tier_id,
          bookingRow.quantity
        );

        if (releaseSeats.changes !== 1) {
          throw new DomainError(
            "Unable to restore ticket inventory",
            "INVALID_STATE"
          );
        }

        const cancelledBooking = db.prepare(`
          SELECT *
          FROM bookings
          WHERE id = ?
        `).get(bookingId);

        db.exec("COMMIT");

        return toBooking(cancelledBooking);
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    close() {
      db.close();
    }
  };
}