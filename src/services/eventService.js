import { newId } from "../domain/ids.js";
import { searchEvents } from "../domain/eventSearch.js";
import { DomainError } from "../domain/errors.js";

function requireUser(userId) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new DomainError("User identity is required", "UNAUTHENTICATED");
  }

  return userId.trim();
}

function requireEventOwner(event, userId) {
  if (event.organizerId !== userId) {
    throw new DomainError(
      "You are not allowed to manage this event",
      "FORBIDDEN"
    );
  }
}

function isValidDate(date) {
  if (typeof date !== "string") {
    return false;
  }

  const timestamp = Date.parse(date);

  if (Number.isNaN(timestamp)) {
    return false;
  }

  const datePart = date.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);

  const checkDate = new Date(Date.UTC(year, month - 1, day));

  return (
    checkDate.getUTCFullYear() === year &&
    checkDate.getUTCMonth() === month - 1 &&
    checkDate.getUTCDate() === day
  );
}

function toApiEvent(event, includeTiers = false) {
  const {
    date,
    cheapestPriceCents,
    tiers,
    ...details
  } = event;

  return {
    ...details,
    startsAt: date,
    tierCount: tiers?.length ?? 0,
    ...(cheapestPriceCents !== undefined
      ? { minPriceCents: cheapestPriceCents }
      : {}),
    ...(includeTiers && tiers !== undefined
      ? { tiers: tiers.map(toApiTier) }
      : {})
  };
}

function toApiTier(tier) {
  return {
    id: tier.id,
    eventId: tier.eventId,
    name: tier.name,
    priceCents: tier.priceCents,
    capacity: tier.capacity,
    sold: tier.sold,
    seatsLeft: tier.seatsLeft
  };
}

function createEventSummary(event, tiers) {
  const cheapestPriceCents = tiers.length > 0
    ? Math.min(...tiers.map((tier) => tier.priceCents))
    : null;

  const seatsLeft = tiers.reduce(
    (total, tier) => total + tier.seatsLeft,
    0
  );

  return {
    ...event,
    tiers,
    cheapestPriceCents,
    seatsLeft
  };
}

export function createEventService(repository) {
  if (
    !repository ||
    typeof repository.getEvent !== "function" ||
    typeof repository.getAllEvents !== "function" ||
    typeof repository.getTiersForEvent !== "function" ||
    typeof repository.saveEvent !== "function" ||
    typeof repository.saveTier !== "function" ||
    typeof repository.deleteEvent !== "function"
  ) {
    throw new TypeError("A valid repository is required");
  }

  async function getSummaries(publishedOnly = true) {
    const events = await repository.getAllEvents();
    const summaries = [];

    for (const event of events) {
      if (publishedOnly && event.status !== "published") {
        continue;
      }

      const tiers = await repository.getTiersForEvent(event.id);
      summaries.push(createEventSummary(event, tiers));
    }

    return summaries;
  }

  return {
    async create(userId, eventData) {
      const organizerId = requireUser(userId);

      if (
        !eventData ||
        typeof eventData !== "object" ||
        Array.isArray(eventData)
      ) {
        throw new DomainError(
          "Event information must be provided as an object",
          "VALIDATION"
        );
      }

      const { title, city, venue, isFree = false } = eventData;
      const date = eventData.startsAt;

      if (
        typeof title !== "string" ||
        !title.trim() ||
        typeof city !== "string" ||
        !city.trim() ||
        typeof venue !== "string" ||
        !venue.trim() ||
        !isValidDate(date) ||
        typeof isFree !== "boolean"
      ) {
        throw new DomainError(
          "A valid title, city, venue and date are required",
          "VALIDATION"
        );
      }

      const event = {
        id: newId(),
        organizerId,
        title: title.trim(),
        city: city.trim(),
        venue: venue.trim(),
        date,
        status: "draft",
        isFree
      };

      await repository.saveEvent(event);

      return toApiEvent(event);
    },

    async update(userId, eventId, eventData) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      if (
        !eventData ||
        typeof eventData !== "object" ||
        Array.isArray(eventData)
      ) {
        throw new DomainError("Event information must be an object", "VALIDATION");
      }

      const { title, city, venue, isFree = event.isFree } = eventData;
      const date = eventData.startsAt;

      if (
        typeof title !== "string" || !title.trim() ||
        typeof city !== "string" || !city.trim() ||
        typeof venue !== "string" || !venue.trim() ||
        !isValidDate(date) ||
        typeof isFree !== "boolean"
      ) {
        throw new DomainError(
          "A valid title, city, venue and date are required",
          "VALIDATION"
        );
      }

      const existingTiers = await repository.getTiersForEvent(eventId);
      const existingById = new Map(existingTiers.map((tier) => [tier.id, tier]));

      if (eventData.tiers !== undefined && !Array.isArray(eventData.tiers)) {
        throw new DomainError("Ticket tiers must be an array", "VALIDATION");
      }

      const updatedTiers = [];

      for (const tierData of eventData.tiers ?? []) {
        if (
          !tierData ||
          typeof tierData !== "object" ||
          Array.isArray(tierData)
        ) {
          throw new DomainError("Invalid ticket tier information", "VALIDATION");
        }

        const { id, name, priceCents, capacity } = tierData;

        if (
          typeof name !== "string" || !name.trim() ||
          !Number.isSafeInteger(priceCents) || priceCents < 0 ||
          !Number.isSafeInteger(capacity) || capacity < 1
        ) {
          throw new DomainError(
            "A valid ticket name, price and capacity are required",
            "VALIDATION"
          );
        }

        let tier;

        if (id !== undefined && id !== null) {
          tier = existingById.get(id);

          if (!tier) {
            throw new DomainError(
              "Ticket tier does not belong to this event",
              "FORBIDDEN"
            );
          }

          if (capacity < tier.sold) {
            throw new DomainError(
              "Capacity cannot be lower than tickets already sold",
              "INVALID_STATE"
            );
          }

          tier = {
            ...tier,
            name: name.trim(),
            priceCents,
            capacity,
            seatsLeft: capacity - tier.sold
          };
        } else {
          tier = {
            id: newId(),
            eventId,
            name: name.trim(),
            priceCents,
            capacity,
            sold: 0,
            seatsLeft: capacity
          };
        }

        await repository.saveTier(tier);
        updatedTiers.push(tier);
      }

      const submittedIds = new Set(
        updatedTiers.map((tier) => tier.id)
      );

      for (const tier of existingTiers) {
        if (!submittedIds.has(tier.id)) {
          updatedTiers.push(tier);
        }
      }

      event.title = title.trim();
      event.city = city.trim();
      event.venue = venue.trim();
      event.date = date;
      event.isFree = isFree;

      await repository.saveEvent(event);

      return toApiEvent(
        createEventSummary(event, updatedTiers),
        true
      );
    },

    async addTicketTier(userId, eventId, tierData) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      if (
        !tierData ||
        typeof tierData !== "object" ||
        Array.isArray(tierData)
      ) {
        throw new DomainError(
          "Ticket tier information must be provided as an object",
          "VALIDATION"
        );
      }

      const { name, priceCents, capacity } = tierData;

      if (
        typeof name !== "string" ||
        !name.trim() ||
        !Number.isSafeInteger(priceCents) ||
        priceCents < 0 ||
        !Number.isSafeInteger(capacity) ||
        capacity < 1
      ) {
        throw new DomainError(
          "A valid name, price and capacity are required",
          "VALIDATION"
        );
      }

      const tier = {
        id: newId(),
        eventId,
        name: name.trim(),
        priceCents,
        capacity,
        sold: 0,
        seatsLeft: capacity
      };

      await repository.saveTier(tier);

      return toApiTier(tier);
    },

    async publish(userId, eventId) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      const tiers = await repository.getTiersForEvent(eventId);

      event.status = "published";
      await repository.saveEvent(event);

      return toApiEvent(createEventSummary(event, tiers));
    },

    async delete(userId, eventId) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);
      await repository.deleteEvent(eventId);

      return { id: eventId, deleted: true };
    },

    async unpublish(userId, eventId) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      event.status = "draft";
      await repository.saveEvent(event);

      const tiers = await repository.getTiersForEvent(eventId);

      return toApiEvent(createEventSummary(event, tiers));
    },

    async listForOrganizer(userId) {
      const organizerId = requireUser(userId);
      const events = await repository.getAllEvents();
      const results = [];

      for (const event of events) {
        if (event.organizerId !== organizerId) continue;
        const tiers = await repository.getTiersForEvent(event.id);
        results.push(toApiEvent(createEventSummary(event, tiers), true));
      }

      return results;
    },

    async search(criteria = {}, sortBy = "date") {
      const summaries = await getSummaries(true);

      const results = searchEvents(
        summaries,
        {
          q: criteria.q,
          city: criteria.city,
          from: criteria.from,
          to: criteria.to,
          maxPriceCents: criteria.maxPriceCents,
          onlyAvailable: criteria.onlyAvailable
        },
        sortBy
      );

      return results.map((event) => toApiEvent(event));
    },

    async getById(eventId, userId = null) {
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      if (event.status !== "published" && event.organizerId !== userId) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      const tiers = await repository.getTiersForEvent(eventId);
      const details = createEventSummary(event, tiers);

      return toApiEvent(details, true);
    }
  };
}
