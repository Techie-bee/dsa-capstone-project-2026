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
      expiredAt: row.expired_at ?? null,
      refundAmountCents: row.refund_amount_cents ?? 0,
      transactionId: row.transaction_id,
      refundTransactionId: row.refund_transaction_id ?? null,
      checkedInAt: row.checked_in_at ?? null
    };
  }

  const WAITLIST_OFFER_MS = 2 * 60 * 1000;

  function promoteWaitlist(tierId, now) {
    const offerExpiresAt = new Date(
      Date.parse(now) + WAITLIST_OFFER_MS
    ).toISOString();

    while (true) {
      const tier = db.prepare(
        "SELECT capacity, sold FROM ticket_tiers WHERE id = ?"
      ).get(tierId);

      if (!tier || tier.sold >= tier.capacity) {
        return;
      }

      const next = db.prepare(`
        SELECT id
        FROM waitlist_entries
        WHERE tier_id = ? AND status = 'waiting'
        ORDER BY sequence ASC
        LIMIT 1
      `).get(tierId);

      if (!next) {
        return;
      }

      const reservation = db.prepare(`
        UPDATE ticket_tiers
        SET sold = sold + 1
        WHERE id = ? AND sold < capacity
      `).run(tierId);

      if (reservation.changes !== 1) {
        return;
      }

      const offer = db.prepare(`
        UPDATE waitlist_entries
        SET status = 'offered', offer_expires_at = ?
        WHERE id = ? AND status = 'waiting'
      `).run(offerExpiresAt, next.id);

      if (offer.changes !== 1) {
        db.prepare(
          "UPDATE ticket_tiers SET sold = sold - 1 WHERE id = ?"
        ).run(tierId);
        continue;
      }
    }
  }

  function expireWaitlistOffersInternal(now) {
    const expiredOffers = db.prepare(`
      SELECT id, tier_id
      FROM waitlist_entries
      WHERE status = 'offered'
        AND offer_expires_at IS NOT NULL
        AND offer_expires_at <= ?
      ORDER BY offer_expires_at ASC, sequence ASC
    `).all(now);

    for (const entry of expiredOffers) {
      const update = db.prepare(`
        UPDATE waitlist_entries
        SET status = 'expired'
        WHERE id = ? AND status = 'offered'
          AND offer_expires_at <= ?
      `).run(entry.id, now);

      if (update.changes !== 1) {
        continue;
      }

      const release = db.prepare(`
        UPDATE ticket_tiers
        SET sold = sold - 1
        WHERE id = ? AND sold >= 1
      `).run(entry.tier_id);

      if (release.changes !== 1) {
        throw new DomainError(
          "Unable to release an expired waitlist offer",
          "INVALID_STATE"
        );
      }

      promoteWaitlist(entry.tier_id, now);
    }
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

    async deleteEvent(id) {
      db.exec("BEGIN IMMEDIATE");

      try {
        const event = db.prepare(
          "SELECT id FROM events WHERE id = ?"
        ).get(id);

        if (!event) {
          throw new DomainError("Event not found", "NOT_FOUND");
        }

        const booking = db.prepare(
          "SELECT id FROM bookings WHERE event_id = ? LIMIT 1"
        ).get(id);

        if (booking) {
          throw new DomainError(
            "Cannot delete an event with existing bookings",
            "INVALID_STATE"
          );
        }

        db.prepare(
          "DELETE FROM ticket_tiers WHERE event_id = ?"
        ).run(id);

        db.prepare(
          "DELETE FROM events WHERE id = ?"
        ).run(id);

        db.exec("COMMIT");
        return true;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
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

    async expireWaitlistOffers(now = new Date().toISOString()) {
      db.exec("BEGIN IMMEDIATE");

      try {
        expireWaitlistOffersInternal(now);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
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
          refund_amount_cents,
          transaction_id,
          checked_in_at,
          refund_transaction_id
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
          refund_amount_cents = excluded.refund_amount_cents,
          transaction_id = excluded.transaction_id,
          checked_in_at = excluded.checked_in_at,
          refund_transaction_id = excluded.refund_transaction_id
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
        booking.refundAmountCents ?? 0,
        booking.transactionId ?? null,
        booking.checkedInAt ?? null,
        booking.refundTransactionId ?? null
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
          transactionId: null,
          checkedInAt: null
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

    async expireBookingWithSeatRelease(bookingId, now = new Date().toISOString()) {
      db.exec("BEGIN IMMEDIATE");

      try {
        const bookingRow = db.prepare(
          "SELECT * FROM bookings WHERE id = ?"
        ).get(bookingId);

        if (!bookingRow) {
          throw new DomainError("Booking not found", "NOT_FOUND");
        }

        const booking = toBooking(bookingRow);
        const expired =
          booking.status === "pending" &&
          Date.parse(now) >= Date.parse(booking.createdAt) + 420000;

        if (!expired) {
          db.exec("COMMIT");
          return { booking, expired: false };
        }

        const update = db.prepare(`
          UPDATE bookings
          SET status = 'cancelled', cancelled_at = ?, expired_at = ?
          WHERE id = ? AND status = 'pending'
        `).run(now, now, bookingId);

        if (update.changes !== 1) {
          throw new DomainError("Booking is no longer pending", "INVALID_STATE");
        }

        const release = db.prepare(`
          UPDATE ticket_tiers
          SET sold = sold - ?
          WHERE id = ? AND sold >= ?
        `).run(booking.quantity, booking.tierId, booking.quantity);

        if (release.changes !== 1) {
          throw new DomainError("Unable to restore ticket inventory", "INVALID_STATE");
        }

        expireWaitlistOffersInternal(now);
        promoteWaitlist(booking.tierId, now);

        const updatedRow = db.prepare(
          "SELECT * FROM bookings WHERE id = ?"
        ).get(bookingId);

        db.exec("COMMIT");
        return { booking: toBooking(updatedRow), expired: true };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async cancelBookingWithSeatRelease(bookingId, refund = {}) {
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

        if (!["pending", "paid"].includes(bookingRow.status)) {
          throw new DomainError(
            "This booking cannot be cancelled",
            "INVALID_STATE"
          );
        }

        const refundAmountCents = refund.refundAmountCents ?? 0;
        const refundTransactionId = refund.refundTransactionId ?? null;

        if (!Number.isSafeInteger(refundAmountCents) || refundAmountCents < 0) {
          throw new DomainError("Invalid refund amount", "VALIDATION");
        }

        const cancellationTime = refund.cancelledAt ?? new Date().toISOString();

        const updateBooking = db.prepare(`
          UPDATE bookings
          SET status = 'cancelled',
              cancelled_at = ?,
              refund_amount_cents = ?,
              refund_transaction_id = ?
          WHERE id = ?
          AND status IN ('pending', 'paid')
        `).run(
          cancellationTime,
          refundAmountCents,
          refundTransactionId,
          bookingId
        );

        if (updateBooking.changes === 0) {
          throw new DomainError(
            "This booking cannot be cancelled",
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

        expireWaitlistOffersInternal(cancellationTime);
        promoteWaitlist(bookingRow.tier_id, cancellationTime);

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

    async joinWaitlist({
      eventId,
      tierId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      db.exec("BEGIN IMMEDIATE");

      try {
        const event = db.prepare(
          "SELECT status FROM events WHERE id = ?"
        ).get(eventId);

        if (!event) {
          throw new DomainError("Event not found", "NOT_FOUND");
        }

        if (event.status !== "published") {
          throw new DomainError("Event is not available", "INVALID_STATE");
        }

        const tier = db.prepare(
          "SELECT * FROM ticket_tiers WHERE id = ? AND event_id = ?"
        ).get(tierId, eventId);

        if (!tier) {
          throw new DomainError("Ticket tier not found", "NOT_FOUND");
        }

        if (tier.sold < tier.capacity) {
          throw new DomainError("Tickets are still available", "NOT_SOLD_OUT");
        }

        const existingBooking = db.prepare(`
          SELECT id FROM bookings
          WHERE attendee_id = ? AND event_id = ?
            AND status IN ('pending', 'paid', 'checked_in')
          LIMIT 1
        `).get(attendeeId, eventId);

        if (existingBooking) {
          throw new DomainError(
            "You already have a booking for this event",
            "DUPLICATE"
          );
        }

        const duplicate = db.prepare(`
          SELECT id FROM waitlist_entries
          WHERE tier_id = ? AND attendee_id = ?
            AND status IN ('waiting', 'offered')
          LIMIT 1
        `).get(tierId, attendeeId);

        if (duplicate) {
          throw new DomainError(
            "You are already on this ticket tier's waitlist",
            "DUPLICATE"
          );
        }

        ensureUser(attendeeId);

        const sequence = db.prepare(`
          SELECT COALESCE(MAX(sequence), 0) + 1 AS next_sequence
          FROM waitlist_entries
          WHERE tier_id = ?
        `).get(tierId).next_sequence;

        const entry = {
          id: newId(),
          eventId,
          tierId,
          attendeeId,
          status: "waiting",
          joinedAt: now,
          sequence
        };

        db.prepare(`
          INSERT INTO waitlist_entries (
            id, event_id, tier_id, attendee_id,
            status, joined_at, sequence
          ) VALUES (?, ?, ?, ?, 'waiting', ?, ?)
        `).run(
          entry.id,
          eventId,
          tierId,
          attendeeId,
          now,
          sequence
        );

        db.exec("COMMIT");
        return entry;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async getMyWaitlist(attendeeId, now = new Date().toISOString()) {
      db.exec("BEGIN IMMEDIATE");

      try {
        expireWaitlistOffersInternal(now);

        const rows = db.prepare(`
          SELECT
            w.*,
            e.title AS event_title,
            t.name AS tier_name,
            CASE
              WHEN w.status = 'waiting' THEN (
                SELECT COUNT(*)
                FROM waitlist_entries earlier
                WHERE earlier.tier_id = w.tier_id
                  AND earlier.status = 'waiting'
                  AND earlier.sequence <= w.sequence
              )
              ELSE NULL
            END AS position
          FROM waitlist_entries w
          JOIN events e ON e.id = w.event_id
          JOIN ticket_tiers t ON t.id = w.tier_id
          WHERE w.attendee_id = ?
          ORDER BY w.sequence ASC
        `).all(attendeeId);

        db.exec("COMMIT");

        return rows.map((row) => ({
          id: row.id,
          eventId: row.event_id,
          tierId: row.tier_id,
          eventTitle: row.event_title,
          tierName: row.tier_name,
          status: row.status.toUpperCase(),
          joinedAt: row.joined_at,
          ...(row.status === "waiting"
            ? { position: row.position }
            : {}),
          ...(row.status === "offered"
            ? {
                offer: {
                  expiresAt: row.offer_expires_at,
                  serverNow: now
                }
              }
            : {})
        }));
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async acceptWaitlistOffer({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      db.exec("BEGIN IMMEDIATE");

      try {
        expireWaitlistOffersInternal(now);

        const entry = db.prepare(
          "SELECT * FROM waitlist_entries WHERE id = ?"
        ).get(entryId);

        if (!entry) {
          throw new DomainError("Waitlist entry not found", "NOT_FOUND");
        }

        if (entry.attendee_id !== attendeeId) {
          throw new DomainError("You cannot accept this offer", "FORBIDDEN");
        }

        if (entry.status !== "offered" ||
            !entry.offer_expires_at ||
            Date.parse(entry.offer_expires_at) <= Date.parse(now)) {
          throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
        }

        const tier = db.prepare(
          "SELECT * FROM ticket_tiers WHERE id = ?"
        ).get(entry.tier_id);

        if (!tier) {
          throw new DomainError("Ticket tier not found", "NOT_FOUND");
        }

        const event = db.prepare(
          "SELECT * FROM events WHERE id = ?"
        ).get(entry.event_id);

        if (!event) {
          throw new DomainError("Event not found", "NOT_FOUND");
        }

        let reference = newReference();
        while (db.prepare(
          "SELECT id FROM bookings WHERE reference = ?"
        ).get(reference)) {
          reference = newReference();
        }

        const booking = {
          id: newId(),
          reference,
          eventId: entry.event_id,
          tierId: entry.tier_id,
          attendeeId,
          quantity: 1,
          unitPriceCents: tier.price_cents,
          totalCents: tier.price_cents,
          status: "pending",
          createdAt: now,
          paidAt: null,
          cancelledAt: null,
          refundAmountCents: 0,
          transactionId: null,
          refundTransactionId: null,
          checkedInAt: null
        };

        const accepted = db.prepare(`
          UPDATE waitlist_entries
          SET status = 'accepted'
          WHERE id = ? AND status = 'offered'
        `).run(entryId);

        if (accepted.changes !== 1) {
          throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
        }

        db.prepare(`
          INSERT INTO bookings (
            id, reference, event_id, tier_id, attendee_id,
            quantity, unit_price_cents, total_cents, status,
            created_at, paid_at, cancelled_at, refund_amount_cents,
            transaction_id, refund_transaction_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          0,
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

    async leaveWaitlist({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      db.exec("BEGIN IMMEDIATE");

      try {
        expireWaitlistOffersInternal(now);

        const entry = db.prepare(
          "SELECT * FROM waitlist_entries WHERE id = ?"
        ).get(entryId);

        if (!entry) {
          throw new DomainError("Waitlist entry not found", "NOT_FOUND");
        }

        if (entry.attendee_id !== attendeeId) {
          throw new DomainError("You cannot leave this waitlist entry", "FORBIDDEN");
        }

        if (entry.status !== "waiting") {
          throw new DomainError("Only waiting entries can be cancelled", "INVALID_STATE");
        }

        const update = db.prepare(`
          UPDATE waitlist_entries
          SET status = 'cancelled'
          WHERE id = ? AND status = 'waiting'
        `).run(entryId);

        if (update.changes !== 1) {
          throw new DomainError("This waitlist entry is no longer waiting", "INVALID_STATE");
        }

        db.exec("COMMIT");
        return { ...entry, status: "cancelled" };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async declineWaitlistOffer({
      entryId,
      attendeeId,
      now = new Date().toISOString()
    }) {
      db.exec("BEGIN IMMEDIATE");

      try {
        expireWaitlistOffersInternal(now);

        const entry = db.prepare(
          "SELECT * FROM waitlist_entries WHERE id = ?"
        ).get(entryId);

        if (!entry) {
          throw new DomainError("Waitlist entry not found", "NOT_FOUND");
        }

        if (entry.attendee_id !== attendeeId) {
          throw new DomainError("You cannot decline this offer", "FORBIDDEN");
        }

        if (entry.status !== "offered") {
          throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
        }

        const update = db.prepare(`
          UPDATE waitlist_entries
          SET status = 'declined'
          WHERE id = ? AND status = 'offered'
        `).run(entryId);

        if (update.changes !== 1) {
          throw new DomainError("This waitlist offer is no longer available", "INVALID_STATE");
        }

        const release = db.prepare(`
          UPDATE ticket_tiers
          SET sold = sold - 1
          WHERE id = ? AND sold >= 1
        `).run(entry.tier_id);

        if (release.changes !== 1) {
          throw new DomainError("Unable to release the offered ticket", "INVALID_STATE");
        }

        promoteWaitlist(entry.tier_id, now);

        db.exec("COMMIT");
        return { ...entry, status: "declined" };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    async checkInBooking(reference, eventId, checkedInAt) {
      const result = db.prepare(`
        UPDATE bookings
        SET status = 'checked_in',
            checked_in_at = ?
        WHERE reference = ?
          AND event_id = ?
          AND status = 'paid'
          AND checked_in_at IS NULL
      `).run(
        checkedInAt,
        reference.trim().toUpperCase(),
        eventId
      );

      if (result.changes === 1) {
        return {
          status: "checked_in",
          checkedInAt
        };
      }

      const booking = await this.getBookingByReference(reference);

      if (!booking) {
        return { status: "not_found" };
      }

      if (booking.eventId !== eventId) {
        return { status: "wrong_event" };
      }

      if (booking.status === "checked_in") {
        return {
          status: "duplicate",
          checkedInAt: booking.checkedInAt
        };
      }

      if (booking.status === "cancelled" || booking.status === "refunded") {
        return { status: "cancelled" };
      }

      return { status: "invalid_state" };
    },

    close() {
      db.close();
    }
  };
}