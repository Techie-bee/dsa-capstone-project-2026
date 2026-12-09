# System Architecture

This document describes how the Event Ticketing Platform is organised. The architecture separates HTTP handling, business operations, domain rules, and data access so that each part has a clear responsibility.

## 1. Architecture Layers

The platform follows a layered architecture. Each layer communicates with the layer below it. Lower layers do not call back into higher layers.

```mermaid
flowchart TD
    Browser["Browser / HTTP Client"] --> Routes["HTTP Routes"]
    Routes --> Services["Services"]
    Services --> Rules["Domain Rules"]
    Services --> Repositories["Repositories"]
    Repositories --> Database["Database"]
```

### Responsibilities and restrictions

- **HTTP Routes:** May receive requests, extract information, call services, and return responses. They may not contain business rules or access the database directly.
- **Services:** May coordinate domain rules and repositories to complete business operations. They may not depend on HTTP details or call routes.
- **Domain Rules:** May validate and apply business rules. They may not perform input/output operations or depend on services, repositories, or routes.
- **Repositories:** May read and write data. They may not make business decisions or call services, domain rules, or routes.
- **Database:** Stores persistent information. It does not call application layers.

**Implementation note:** Build 3 establishes the HTTP server, router, and booking state machine. Services, repositories, and the database belong to the intended architecture and will be implemented in later builds.

## 2. Data Model

The data model describes the main information the platform manages and how the records relate to one another.

```mermaid
erDiagram
    USER ||--o{ EVENT : organizes
    USER ||--o{ BOOKING : makes
    EVENT ||--o{ TICKET_TIER : offers
    TICKET_TIER ||--o{ BOOKING : receives

    USER {
        string id PK
        string name
        string email
        string role
    }

    EVENT {
        string id PK
        string organizer_id FK
        string title
        string city
        string venue
        datetime starts_at
        string status
    }

    TICKET_TIER {
        string id PK
        string event_id FK
        string name
        integer price_cents
        integer capacity
        integer sold
    }

    BOOKING {
        string id PK
        string user_id FK
        string tier_id FK
        string reference
        integer quantity
        integer amount_cents
        string status
        datetime created_at
    }
```

### Relationships

- **User and Event:** One user can organise multiple events. Each event belongs to an organiser.
- **User and Booking:** One user can make multiple bookings.
- **Event and Ticket Tier:** One event can offer multiple ticket tiers, such as Regular, VIP, and VVIP.
- **Ticket Tier and Booking:** One ticket tier can receive multiple bookings.
- **Booking:** Connects a user to a ticket tier and records the booking reference, quantity, amount, and status.

**Note:** This is the conceptual data model. The database schema and repository implementation will be developed in a later build.

## 3. Booking Lifecycle

A booking moves through defined states during its lifetime. The state machine controls which movements are allowed and prevents invalid changes.

```mermaid
stateDiagram-v2
    [*] --> pending

    pending --> paid
    pending --> cancelled

    paid --> checked_in
    paid --> refunded
    paid --> cancelled

    cancelled --> [*]
    refunded --> [*]
    checked_in --> [*]
```

### State descriptions

- **Pending:** The booking has been created but payment has not been completed.
- **Paid:** Payment has been confirmed.
- **Cancelled:** The booking has been cancelled.
- **Refunded:** The payment has been refunded.
- **Checked In:** The attendee has been admitted to the event.

### Transition rules

- A pending booking can become paid or cancelled.
- A paid booking can become checked in, refunded, or cancelled.
- A cancelled, refunded, or checked-in booking cannot move to another state.

The state machine is implemented in `src/domain/bookingStateMachine.js`. It provides `canTransition()` to check whether a transition is allowed and `assertTransition()` to reject invalid transitions with an `INVALID_TRANSITION` error.
