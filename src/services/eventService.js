import {
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries
} from "../domain/inventory.js";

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

export function createEventService(repository) {
  if (!repository || typeof repository.getDomainStore !== "function") {
    throw new TypeError("A valid repository is required");
  }

  const store = repository.getDomainStore();

  return {
    async create(userId, eventData) {
      const organizerId = requireUser(userId);

      const event = createEvent(store, {
        title: eventData?.title,
        city: eventData?.city,
        venue: eventData?.venue,
        date: eventData?.startsAt
      });

      event.organizerId = organizerId;

      await repository.saveEvent(event);

      return toApiEvent(event);
    },

    async addTicketTier(userId, eventId, tierData) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      const tier = addTier(store, eventId, tierData);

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

      const publishedEvent = publishEvent(store, eventId);

      await repository.saveEvent(publishedEvent);

      const summaries = listEventSummaries(store, {
        publishedOnly: false
      });

      const summary = summaries.find((item) => item.id === eventId);

      return toApiEvent(summary);
    },

    async unpublish(userId, eventId) {
      const organizerId = requireUser(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      requireEventOwner(event, organizerId);

      const draftEvent = unpublishEvent(store, eventId);

      await repository.saveEvent(draftEvent);

      const summaries = listEventSummaries(store, {
        publishedOnly: false
      });

      const summary = summaries.find((item) => item.id === eventId);

      return toApiEvent(summary);
    },

    async search(criteria = {}, sortBy = "date") {
      const summaries = listEventSummaries(store, {
        publishedOnly: true
      });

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

      const summaries = listEventSummaries(store, {
        publishedOnly: false
      });

      const details = summaries.find((item) => item.id === eventId);

      if (!details) {
        throw new DomainError("Event not found", "NOT_FOUND");
      }

      return toApiEvent(details, true);
    }
  };
}