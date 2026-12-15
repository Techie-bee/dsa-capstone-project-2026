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
      transactionId: row.transaction_id,
      refundedAmountCents: row.refunded_amount_cents ?? 0,
      refundTransactionId: row.refund_transaction_id ?? null,
      expiredAt: row.expired_at ?? null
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
        held: row.held ?? 0,
        seatsLeft: row.capacity - row.sold - (row.held ?? 0)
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
        held: row.held ?? 0,
        seatsLeft: row.capacity - row.sold - (row.held ?? 0)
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
        held: row.held ?? 0,
        seatsLeft: row.capacity - row.sold - (row.held ?? 0)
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
          sold,
          held
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          event_id = excluded.event_id,
          name = excluded.name,
          price_cents = excluded.price_cents,
          capacity = excluded.capacity,
          sold = excluded.sold,
          held = excluded.held
      `).run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold,
        tier.held ?? 0
      );

      return {
        ...tier,
        held: tier.held ?? 0,
        seatsLeft: tier.capacity - tier.sold - (tier.held ?? 0)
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
          transaction_id,
          refunded_amount_cents,
          refund_transaction_id,
          expired_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          transaction_id = excluded.transaction_id,
          refunded_amount_cents = excluded.refunded_amount_cents,
          refund_transaction_id = excluded.refund_transaction_id,
          expired_at = excluded.expired_at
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
        booking.transactionId ?? null,
        booking.refundedAmountCents ?? 0,
        booking.refundTransactionId ?? null,
        booking.expiredAt ?? null
      );

      return booking;
    },

    async createBookingWithSeatReservation({
      tierId,
      attendeeId,
      quantity,
      createdAt = new Date().toISOString()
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
          AND sold + held + ? <= capacity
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
          createdAt,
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
            transaction_id,
            expired_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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

    async cancelBookingWithSeatRelease(
      bookingId,
      { cancelledAt = new Date().toISOString(), expiredAt = null } = {}
    ) {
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
              cancelled_at = ?,
              expired_at = ?
          WHERE id = ?
          AND status = 'pending'
        `).run(cancelledAt, expiredAt, bookingId);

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

    async cancelPaidBookingWithSeatRelease(
      bookingId,
      { refundedAmountCents, refundTransactionId }
    ) {
      db.exec("BEGIN IMMEDIATE");

      try {
        const bookingRow = db.prepare(`
          SELECT *
          FROM bookings
          WHERE id = ?
        `).get(bookingId);

        if (!bookingRow) {
          throw new DomainError("Booking not found", "NOT_FOUND");
        }

        if (bookingRow.status !== "paid") {
          throw new DomainError(
            "Only paid bookings can be cancelled this way",
            "INVALID_STATE"
          );
        }

        if (
          !Number.isSafeInteger(refundedAmountCents) ||
          refundedAmountCents < 0 ||
          refundedAmountCents > bookingRow.total_cents
        ) {
          throw new DomainError("Invalid refund amount", "VALIDATION");
        }

        const cancelledAt = new Date().toISOString();
        const nextStatus = refundedAmountCents > 0
          ? "refunded"
          : "cancelled";

        const updateBooking = db.prepare(`
          UPDATE bookings
          SET status = ?,
              cancelled_at = ?,
              refunded_amount_cents = ?,
              refund_transaction_id = ?
          WHERE id = ?
          AND status = 'paid'
        `).run(
          nextStatus,
          cancelledAt,
          refundedAmountCents,
          refundTransactionId ?? null,
          bookingId
        );

        if (updateBooking.changes !== 1) {
          throw new DomainError(
            "Booking is no longer eligible for cancellation",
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

        const updatedBooking = db.prepare(`
          SELECT *
          FROM bookings
          WHERE id = ?
        `).get(bookingId);

        db.exec("COMMIT");

        return toBooking(updatedBooking);
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },


    async joinWaitlist({ tierId, attendeeId, joinedAt = new Date().toISOString(), quantity = 1 }) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const tier = db.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tierId);
        if (!tier) throw new DomainError("Ticket tier not found", "NOT_FOUND");
        if (tier.capacity - tier.sold - tier.held > 0) {
          throw new DomainError("Tickets are still available", "NOT_SOLD_OUT");
        }
        if (db.prepare("SELECT id FROM waitlist_entries WHERE tier_id = ? AND attendee_id = ? AND status IN ('waiting', 'offered')").get(tierId, attendeeId)) {
          throw new DomainError("Attendee is already on the waitlist", "ALREADY_ON_WAITLIST");
        }
        ensureUser(attendeeId);
        const entry = { id: newId(), tierId, attendeeId, status: "waiting", joinedAt, quantity };
        db.prepare("INSERT INTO waitlist_entries (id, tier_id, attendee_id, status, joined_at, quantity) VALUES (?, ?, ?, ?, ?, ?)").run(entry.id, tierId, attendeeId, entry.status, joinedAt, quantity);
        db.exec("COMMIT");
        return entry;
      } catch (error) {
        db.exec("ROLLBACK");
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          throw new DomainError("Attendee is already on the waitlist", "ALREADY_ON_WAITLIST");
        }
        throw error;
      }
    },

    async getWaitlistEntriesForAttendee(attendeeId) {
      return db.prepare(`
        SELECT w.id, w.tier_id AS tierId, w.attendee_id AS attendeeId,
          w.status, w.joined_at AS joinedAt,
          w.offer_expires_at AS offerExpiresAt, w.quantity,
          e.title AS eventTitle, t.name AS tierName,
          CASE WHEN w.status = 'waiting' THEN (
            SELECT COUNT(*) FROM waitlist_entries q
            WHERE q.tier_id = w.tier_id AND q.status = 'waiting'
              AND (q.joined_at < w.joined_at OR
                (q.joined_at = w.joined_at AND q.rowid <= w.rowid))
          ) ELSE NULL END AS position
        FROM waitlist_entries w
        JOIN ticket_tiers t ON t.id = w.tier_id
        JOIN events e ON e.id = t.event_id
        WHERE w.attendee_id = ?
        ORDER BY w.joined_at DESC
      `).all(attendeeId);
    },

    async declineWaitlistOffer(entryId) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const entry = db.prepare(
          "SELECT * FROM waitlist_entries WHERE id = ? AND status = 'offered'"
        ).get(entryId);
        if (!entry) {
          throw new DomainError("Waitlist offer is no longer active", "OFFER_EXPIRED");
        }
        const release = db.prepare(
          "UPDATE ticket_tiers SET held = held - ? WHERE id = ? AND held >= ?"
        ).run(entry.quantity, entry.tier_id, entry.quantity);
        if (release.changes !== 1) {
          throw new DomainError("Unable to release offer hold", "INVALID_STATE");
        }
        db.prepare(
          "UPDATE waitlist_entries SET status = 'expired' WHERE id = ? AND status = 'offered'"
        ).run(entryId);
        db.exec("COMMIT");
        return { id: entry.id, tierId: entry.tier_id, quantity: entry.quantity };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async getNextWaitlistEntry(tierId) {
      return db.prepare("SELECT id, tier_id AS tierId, attendee_id AS attendeeId, status, joined_at AS joinedAt, offer_expires_at AS offerExpiresAt, quantity FROM waitlist_entries WHERE tier_id = ? AND status = 'waiting' ORDER BY joined_at ASC, rowid ASC LIMIT 1").get(tierId) ?? null;
    },

    async createWaitlistOffer(entryId, expiresAt) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const entry = db.prepare("SELECT * FROM waitlist_entries WHERE id = ? AND status = 'waiting'").get(entryId);
        if (!entry) throw new DomainError("Waitlist entry is no longer waiting", "INVALID_STATE");
        const hold = db.prepare("UPDATE ticket_tiers SET held = held + ? WHERE id = ? AND sold + held + ? <= capacity").run(entry.quantity, entry.tier_id, entry.quantity);
        if (hold.changes !== 1) {
          db.exec("COMMIT");
          return null;
        }
        db.prepare("UPDATE waitlist_entries SET status = 'offered', offer_expires_at = ? WHERE id = ? AND status = 'waiting'").run(expiresAt, entryId);
        const updated = db.prepare("SELECT id, tier_id AS tierId, attendee_id AS attendeeId, status, joined_at AS joinedAt, offer_expires_at AS offerExpiresAt, quantity FROM waitlist_entries WHERE id = ?").get(entryId);
        db.exec("COMMIT");
        return updated;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async getWaitlistEntry(entryId) {
      return db.prepare("SELECT id, tier_id AS tierId, attendee_id AS attendeeId, status, joined_at AS joinedAt, offer_expires_at AS offerExpiresAt, quantity FROM waitlist_entries WHERE id = ?").get(entryId) ?? null;
    },

    async getExpiredWaitlistOffers(now) {
      return db.prepare("SELECT id, tier_id AS tierId, attendee_id AS attendeeId, status, joined_at AS joinedAt, offer_expires_at AS offerExpiresAt, quantity FROM waitlist_entries WHERE status = 'offered' AND offer_expires_at <= ? ORDER BY offer_expires_at ASC").all(now);
    },

    async expireWaitlistOffer(entryId, now) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const entry = db.prepare("SELECT * FROM waitlist_entries WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?").get(entryId, now);
        if (!entry) {
          db.exec("COMMIT");
          return null;
        }
        const release = db.prepare("UPDATE ticket_tiers SET held = held - ? WHERE id = ? AND held >= ?").run(entry.quantity, entry.tier_id, entry.quantity);
        if (release.changes !== 1) throw new DomainError("Unable to release expired offer hold", "INVALID_STATE");
        db.prepare("UPDATE waitlist_entries SET status = 'expired' WHERE id = ? AND status = 'offered'").run(entryId);
        db.exec("COMMIT");
        return { id: entry.id, tierId: entry.tier_id, quantity: entry.quantity };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async acceptWaitlistOffer(entryId, { now = new Date().toISOString(), createdAt = now } = {}) {
      db.exec("BEGIN IMMEDIATE");
      let expired = false;
      try {
        const entry = db.prepare("SELECT * FROM waitlist_entries WHERE id = ? AND status = 'offered'").get(entryId);
        if (!entry) throw new DomainError("Waitlist offer has expired", "OFFER_EXPIRED");

        if (new Date(now).getTime() >= new Date(entry.offer_expires_at).getTime()) {
          const release = db.prepare("UPDATE ticket_tiers SET held = held - ? WHERE id = ? AND held >= ?").run(entry.quantity, entry.tier_id, entry.quantity);
          if (release.changes !== 1) throw new DomainError("Unable to release expired offer hold", "INVALID_STATE");
          db.prepare("UPDATE waitlist_entries SET status = 'expired' WHERE id = ? AND status = 'offered'").run(entryId);
          expired = true;
          db.exec("COMMIT");
        } else {
          const tier = db.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(entry.tier_id);
          if (!tier || tier.held < entry.quantity) throw new DomainError("Offer seat hold is missing", "INVALID_STATE");
          const booking = {
            id: newId(),
            reference: newReference(),
            eventId: tier.event_id,
            tierId: entry.tier_id,
            attendeeId: entry.attendee_id,
            quantity: entry.quantity,
            unitPriceCents: tier.price_cents,
            totalCents: tier.price_cents * entry.quantity,
            status: "pending",
            createdAt,
            paidAt: null,
            cancelledAt: null,
            transactionId: null
          };
          const updateTier = db.prepare("UPDATE ticket_tiers SET held = held - ?, sold = sold + ? WHERE id = ? AND held >= ? AND sold + held <= capacity").run(entry.quantity, entry.quantity, entry.tier_id, entry.quantity);
          if (updateTier.changes !== 1) throw new DomainError("Unable to convert offer hold into booking", "INVALID_STATE");
          db.prepare("UPDATE waitlist_entries SET status = 'accepted' WHERE id = ? AND status = 'offered'").run(entryId);
          db.prepare("INSERT INTO bookings (id, reference, event_id, tier_id, attendee_id, quantity, unit_price_cents, total_cents, status, created_at, paid_at, cancelled_at, transaction_id, expired_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(booking.id, booking.reference, booking.eventId, booking.tierId, booking.attendeeId, booking.quantity, booking.unitPriceCents, booking.totalCents, booking.status, booking.createdAt, null, null, null, null);
          db.exec("COMMIT");
          return booking;
        }
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      if (expired) throw new DomainError("Waitlist offer has expired", "OFFER_EXPIRED");
    },

    close() {
      db.close();
    }
  };
}