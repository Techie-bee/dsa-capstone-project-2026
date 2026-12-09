import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

function isValidDate(value) {
  if (typeof value !== "string") {
    return false;
  }

  const timestamp = Date.parse(value);

  if (Number.isNaN(timestamp)) {
    return false;
  }

  const datePart = value.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);

  const checkDate = new Date(Date.UTC(year, month - 1, day));

  return (
    /^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value) &&
    checkDate.getUTCFullYear() === year &&
    checkDate.getUTCMonth() === month - 1 &&
    checkDate.getUTCDate() === day
  );
}

function getDateTimestamp(value) {
  return Date.parse(value);
}

function compareText(first, second) {
  const firstText = String(first ?? "").toLowerCase();
  const secondText = String(second ?? "").toLowerCase();

  if (firstText < secondText) {
    return -1;
  }

  if (firstText > secondText) {
    return 1;
  }

  return 0;
}

function compareTitleAndId(first, second) {
  const titleComparison = compareText(first.title, second.title);

  if (titleComparison !== 0) {
    return titleComparison;
  }

  return compareText(first.id, second.id);
}

export function filterEvents(summaries, criteria = {}) {
  if (!Array.isArray(summaries)) {
    throw new TypeError("Event summaries must be an array");
  }

  if (!criteria || typeof criteria !== "object" || Array.isArray(criteria)) {
    throw new DomainError(
      "Search criteria must be an object",
      "VALIDATION"
    );
  }

  const {
    q,
    city,
    from,
    to,
    maxPriceCents,
    onlyAvailable
  } = criteria;

  if (from !== undefined && !isValidDate(from)) {
    throw new DomainError("Invalid start date", "VALIDATION");
  }

  if (to !== undefined && !isValidDate(to)) {
    throw new DomainError("Invalid end date", "VALIDATION");
  }

  if (
    maxPriceCents !== undefined &&
    (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)
  ) {
    throw new DomainError("Invalid maximum price", "VALIDATION");
  }

  let fromTimestamp;
  let toTimestamp;

  if (from !== undefined) {
    fromTimestamp = getDateTimestamp(from);
  }

  if (to !== undefined) {
    toTimestamp = getDateTimestamp(to);

    // A date-only "to" value includes the entire day.
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      toTimestamp += 24 * 60 * 60 * 1000;
    }
  }

  return summaries.filter((event) => {
    if (q !== undefined) {
      const query = String(q).toLowerCase();

      const matchesText =
        String(event.title ?? "").toLowerCase().includes(query) ||
        String(event.venue ?? "").toLowerCase().includes(query);

      if (!matchesText) {
        return false;
      }
    }

    if (
      city !== undefined &&
      compareText(event.city, city) !== 0
    ) {
      return false;
    }

    const eventTimestamp = getDateTimestamp(event.date);

    if (
      fromTimestamp !== undefined &&
      eventTimestamp < fromTimestamp
    ) {
      return false;
    }

    if (
      toTimestamp !== undefined &&
      eventTimestamp >= toTimestamp
    ) {
      return false;
    }

    if (maxPriceCents !== undefined) {
      if (
        event.cheapestPriceCents === null ||
        event.cheapestPriceCents === undefined ||
        event.cheapestPriceCents > maxPriceCents
      ) {
        return false;
      }
    }

    if (onlyAvailable && !(event.seatsLeft > 0)) {
      return false;
    }

    return true;
  });
}

export function sortEvents(summaries, sortBy = "date") {
  if (!Array.isArray(summaries)) {
    throw new TypeError("Event summaries must be an array");
  }

  const comparators = {
    date: (first, second) => {
      const difference =
        getDateTimestamp(first.date) -
        getDateTimestamp(second.date);

      return difference || compareTitleAndId(first, second);
    },

    price: (first, second) => {
      const firstPrice = first.cheapestPriceCents;
      const secondPrice = second.cheapestPriceCents;

      if (firstPrice == null && secondPrice != null) {
        return 1;
      }

      if (firstPrice != null && secondPrice == null) {
        return -1;
      }

      if (firstPrice != null && secondPrice != null) {
        const difference = firstPrice - secondPrice;

        if (difference !== 0) {
          return difference;
        }
      }

      return compareTitleAndId(first, second);
    },

    availability: (first, second) => {
      const difference = second.seatsLeft - first.seatsLeft;

      return difference || compareTitleAndId(first, second);
    }
  };

  if (!Object.hasOwn(comparators, sortBy)) {
    throw new DomainError(
      "Invalid sorting option",
      "VALIDATION"
    );
  }

  return mergeSort(summaries, comparators[sortBy]);
}

export function searchEvents(
  summaries,
  criteria = {},
  sortBy = "date"
) {
  const filteredEvents = filterEvents(summaries, criteria);

  return sortEvents(filteredEvents, sortBy);
}